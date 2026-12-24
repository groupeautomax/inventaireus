/* =========================================================================
   carfax-analyse.js — Admin › Analyse CARFAX (23 déc. 2026) : les rapports commandés alors qu'un rapport valide existait déjà,
   par mois et par concession ; le volume annuel sans les doubles et le coût selon un prix ; les NIV confirmés.
   Propriétaire seulement. Les données viennent du serveur (onglet CarfaxMensuel, CarfaxAnalyse.gs) : AUCUN chiffre ni NIV ici, le
   site est public. AMX.carfaxAnalyse.carteAdmin() → une carte qui lit ses données la première fois qu'elle est montrée.
   ========================================================================= */
(function () {
  'use strict';
  var AMX = window.AMX, h = AMX.h;
  var MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juill.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  var MESURES = [
    { k: 'commandes', t: 'Rapports commandés' }, { k: 'doubles', t: 'Rapport déjà existant' }, { k: 'part', t: '% en double' }, { k: 'autreConcession', t: 'Aussi commandé par une autre concession' },
    { k: 'encanDeja', t: 'Encan : rapport déjà existant' }, { k: 'apresVente', t: 'Commandés après la vente' }, { k: 'evalues', t: 'Évalué seulement' }, { k: 'sansTrace', t: 'Aucune trace chez nous' }
  ];
  function css() {
    if (document.getElementById('css-cfxa')) return;
    var s = document.createElement('style'); s.id = 'css-cfxa';
    s.textContent = [
      '.cfxa h3 { margin: 22px 0 6px; font-size: 15px; } .cfxa h3:first-child { margin-top: 0; }',
      '.cfxa .cfxa-tuiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }',
      '.cfxa .cfxa-tuile { border: 1px solid var(--ligne); border-radius: var(--rayon-s); padding: 10px 12px; } .cfxa .cfxa-tuile b { display: block; font-size: 24px; font-variant-numeric: tabular-nums; }',
      '.cfxa .cfxa-tuile span { font-size: 12.5px; color: var(--encre-3); }',
      '.cfxa .cfxa-defile { overflow-x: auto; } .cfxa .cfxa-long { max-height: 460px; overflow: auto; }',
      '.cfxa table { border-collapse: collapse; width: 100%; font-size: 13.5px; font-variant-numeric: tabular-nums; }',
      '.cfxa th, .cfxa td { padding: 6px 10px; border-top: 1px solid var(--ligne); text-align: right; white-space: nowrap; } .cfxa th { font-size: 12.5px; color: var(--encre-3); border-top: none; white-space: normal; }',
      '.cfxa .g { text-align: left; } .cfxa tr.total td { font-weight: 700; } .cfxa .cfxa-long th { position: sticky; top: 0; background: var(--carte); } .cfxa .cfxa-long table { font-size: 12.5px; }',
      '.cfxa .cfxa-choix { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin: 6px 0 8px; } .cfxa .cfxa-choix .saisie { width: auto; max-width: 100%; }',
      '.cfxa .mono { font-family: var(--mono); }'
    ].join('\n');
    document.head.appendChild(s);
  }
  function n(x) { return Math.round(x).toLocaleString('fr-CA'); }
  function pct(a, b) { return b ? Math.round(100 * a / b) + ' %' : '—'; }
  function libMois(m) { var p = String(m).split('-'); return (MOIS[Number(p[1]) - 1] || m) + ' ' + p[0]; }
  function somme(l, k) { return l.reduce(function (t, r) { return t + (Number(r[k]) || 0); }, 0); }
  function uniques(l, k) { var v = []; l.forEach(function (r) { if (v.indexOf(r[k]) < 0) v.push(r[k]); }); return v; }
  function table(tetes, rangs, gauche) {
    gauche = gauche || 1;
    var c = function (tag) { return function (x, i) { var e = h(tag + (i < gauche ? '.g' : '')); if (x && x.nodeType) e.appendChild(x); else e.textContent = x === undefined || x === null ? '' : String(x); return e; }; };
    return h('table', [h('thead', [h('tr', tetes.map(c('th')))]), h('tbody', rangs.map(function (r) { return h('tr' + (r.total ? '.total' : ''), r.map(c('td'))); }))]);
  }
  function total(r) { r.total = true; return r; }
  function valeur(l, k) { return k === 'part' ? pct(somme(l, 'doubles'), somme(l, 'commandes')) : n(somme(l, k)); }

  /** Le volume annuel : [{ concession, actuel, doubles, net }] — six mois ramenés à un an. */
  function annuel(volume) {
    return (volume || []).map(function (v) { var a = v.sixMois * 365 / v.jours, d = v.doubles * 365 / v.jours; return { concession: v.concession, actuel: a, doubles: d, net: a - d }; });
  }

  function dessiner(corps, d) {
    AMX.vider(corps);
    var cies = uniques(d.mois, 'concession'), mois = uniques(d.mois, 'mois').sort(), an = annuel(d.volume);
    var partiels = {}; d.mois.forEach(function (r) { if (r.note) partiels[r.mois] = r.note; });
    corps.appendChild(h('p.doux.petit', { style: { margin: '0 0 12px' }, text: 'Du 27 juin au 22 décembre 2026, commandes faites sur le site CARFAX et dans ScanAutomax. Un double : un rapport valide existait déjà le jour de la commande, peu importe qui l\'a acheté.' }));
    var tuile = function (v, t) { return h('div.cfxa-tuile', [h('b', { text: v }), h('span', { text: t })]); };
    corps.appendChild(h('div.cfxa-tuiles', [
      tuile(n(somme(d.mois, 'commandes')), 'rapports commandés'), tuile(n(somme(d.mois, 'doubles')) + ' (' + pct(somme(d.mois, 'doubles'), somme(d.mois, 'commandes')) + ')', 'alors qu\'un rapport existait déjà'),
      tuile(n(somme(d.mois, 'autreConcession')), 'commandés par deux concessions'), tuile(n(somme(d.mois, 'encanDeja')) + ' sur ' + n(somme(d.mois, 'encan')), 'à l\'encan, rapport déjà existant'), tuile(n(somme(an, 'net')), 'besoin réel par année, sans les doubles')
    ]));

    /* 1. Par mois et par concession */
    corps.appendChild(h('h3', { text: 'Par mois et par concession' }));
    var choix = h('select.saisie', { 'aria-label': 'Donnée montrée' }, MESURES.map(function (m) { return h('option', { value: m.k, text: m.t }); })), zone = h('div.cfxa-defile');
    var parMois = function () {
      var k = choix.value;
      var rangs = mois.map(function (m) {
        var l = d.mois.filter(function (r) { return r.mois === m; });
        return [libMois(m) + (partiels[m] ? ' *' : '')].concat(cies.map(function (c) { return valeur(l.filter(function (r) { return r.concession === c; }), k); }), [valeur(l, k)]);
      });
      rangs.push(total(['Total'].concat(cies.map(function (c) { return valeur(d.mois.filter(function (r) { return r.concession === c; }), k); }), [valeur(d.mois, k)])));
      AMX.vider(zone); zone.appendChild(table(['Mois'].concat(cies, ['Groupe']), rangs));
    };
    choix.addEventListener('change', parMois); parMois();
    corps.appendChild(h('div.cfxa-choix', [choix])); corps.appendChild(zone);
    var notes = Object.keys(partiels).sort().map(function (m) { return libMois(m) + ' : ' + partiels[m].replace(/^Partiel : /, ''); });
    if (notes.length) corps.appendChild(h('p.doux.petit', { style: { margin: '6px 0 0' }, text: '* Mois partiel (' + notes.join(' ; ') + ').' }));
    if (d.suite && d.suite.length) {
      corps.appendChild(h('h3', { text: 'Mois suivants, ScanAutomax seulement' }));
      corps.appendChild(h('div.cfxa-defile', [table(['Mois'].concat(cies, ['Groupe']), d.suite.slice().sort(function (a, b) { return a.mois.localeCompare(b.mois); }).map(function (m) { return [libMois(m.mois)].concat(cies.map(function (c) { return n(parNom(m.parConcession, c)); }), [n(m.total)]); }))]));
      corps.appendChild(h('p.doux.petit', { style: { margin: '6px 0 0' }, text: 'Les commandes faites sur le site CARFAX ne sont pas dans ces mois-là.' }));
    }

    /* 2. Volume annuel et coût */
    if (an.length) {
      corps.appendChild(h('h3', { text: 'Volume annuel, pour négocier' }));
      var rv = an.map(function (v) { return [v.concession, n(v.actuel), n(v.doubles), n(v.net), n(v.net / 12)]; });
      rv.push(total(['Groupe', n(somme(an, 'actuel')), n(somme(an, 'doubles')), n(somme(an, 'net')), n(somme(an, 'net') / 12)]));
      corps.appendChild(h('div.cfxa-defile', [table(['Concession', 'Par année, comme aujourd\'hui', 'Doubles à enlever', 'Besoin réel par année', 'Besoin réel par mois'], rv)]));
      var prix = h('input.saisie', { type: 'number', min: '0', step: '0.5', value: '15', inputmode: 'decimal', 'aria-label': 'Prix par rapport', style: { width: '100px' } }), cout = h('span');
      var calc = function () {
        var p = Number(String(prix.value).replace(',', '.'));
        cout.textContent = p > 0 ? 'Avec les doubles : ' + n(somme(an, 'actuel') * p) + ' $ par année. Sans les doubles : ' + n(somme(an, 'net') * p) + ' $, soit ' + n(somme(an, 'net') * p / 12) + ' $ par mois.' : 'Entrez un prix.';
      };
      prix.addEventListener('input', calc); calc();
      corps.appendChild(h('div.cfxa-choix', { style: { marginTop: '10px' } }, [h('span', { text: 'À' }), prix, h('span', { text: '$ par rapport :' }), cout]));
      corps.appendChild(h('p.doux.petit', { style: { margin: 0 }, text: 'Prix d\'exemple, avant taxes. Six mois ramenés à un an : gardez une marge d\'environ 10 %.' }));
    }

    /* 3. Les NIV */
    corps.appendChild(h('h3', { text: 'Les NIV confirmés' }));
    var fc = h('select.saisie', { 'aria-label': 'Concession' }, [h('option', { value: '', text: 'Toutes les concessions' })].concat(cies.map(function (c) { return h('option', { value: c, text: c }); })));
    var fm = h('select.saisie', { 'aria-label': 'Mois' }, [h('option', { value: '', text: 'Tous les mois' })].concat(mois.map(function (m) { return h('option', { value: m, text: libMois(m) }); })));
    var fg = h('select.saisie', { 'aria-label': 'Genre' }, [['', 'Tous les cas'], ['encan', 'Achat à l\'encan'], ['groupe', 'Déjà commandé dans le groupe']].map(function (x) { return h('option', { value: x[0], text: x[1] }); }));
    var nb = h('span.doux.petit'), zn = h('div.cfxa-long');
    var parNiv = function () {
      var l = d.niv.filter(function (r) { return (!fc.value || r.concession === fc.value) && (!fm.value || r.commande.slice(0, 7) === fm.value) && (!fg.value || r[fg.value]); });
      nb.textContent = n(l.length) + ' commande' + (l.length > 1 ? 's' : '');
      AMX.vider(zn);
      zn.appendChild(table(['Commandé le', 'Concession', 'NIV', 'Rapport', 'Rapport existant du', 'Déjà commandé par', 'Encan', 'Vendu le', 'Commandé par', 'Âge (jours)'], l.map(function (r) {
        var sur = /^https:\/\/vhr\.carfax\.ca\//i.test(r.lien || '');
        return [r.commande, r.concession, h('span.mono', { text: r.niv }), sur ? h('a', { href: r.lien, target: '_blank', rel: 'noopener', text: 'Ouvrir' }) : '', r.rapport, r.groupe, r.encan, r.vente, r.voie, r.age];
      }), 9));
    };
    [fc, fm, fg].forEach(function (s) { s.addEventListener('change', parNiv); }); parNiv();
    corps.appendChild(h('div.cfxa-choix', [fc, fm, fg, nb])); corps.appendChild(zn);
    corps.appendChild(h('p.doux.petit', { style: { margin: '8px 0 0' }, text: '94 % des NIV ont été vérifiés un par un chez CARFAX ; les autres, surtout chez BMW et VW, sont estimés dans les totaux et ne sont pas dans cette liste. Données : onglet CarfaxMensuel du classeur.' }));
  }
  /* « Ste Marie Automobiles Ltée » (script) ↔ « Ste-Marie » (onglet) : le premier mot suffit. */
  function mot(s) { return String(s).toLowerCase().replace(/[^a-z ]+/g, ' ').trim().split(' ').filter(function (x) { return x !== 'ste'; })[0] || ''; }
  function parNom(o, c) { var v = 0, m = mot(c).replace(/^vw$/, 'volkswagen'); Object.keys(o || {}).forEach(function (k) { if (mot(k) === m) v += o[k]; }); return v; }

  function carteAdmin() {
    css();
    var corps = h('div.carte-corps.cfxa', [h('p.doux.petit', { text: 'Lecture…' })]), lu = false;
    var carte = h('div.carte.admin-parametres', [h('div.carte-entete', [h('h2', 'Analyse CARFAX')]), corps]);
    carte.charger = function () {
      if (lu) return; lu = true;
      AMX.get({ cfxEtat: 1, cfxAnalyse: 1 }, { secours: false, lot: false, lectures: false, delai: 60000 }).then(function (d) {
        if (!d || d.refuse || d.ok === false) throw new Error((d && d.erreur) || 'Lecture impossible.');
        if (!Array.isArray(d.mois)) throw new Error('Le script n\'est pas à jour : déployez CarfaxAnalyse.gs.');
        dessiner(corps, d);
      }).catch(function (e) {
        lu = false; AMX.vider(corps);
        corps.appendChild(h('p', { text: 'Analyse CARFAX : ' + AMX.erreurTexte(e) }));
        corps.appendChild(h('button.btn.petit', { type: 'button', text: 'Réessayer', onclick: function () { AMX.vider(corps); corps.appendChild(h('p.doux.petit', { text: 'Lecture…' })); carte.charger(); } }));
      });
    };
    return carte;
  }
  AMX.carfaxAnalyse = { carteAdmin: carteAdmin, annuel: annuel };
})();
