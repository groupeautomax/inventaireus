/* Marketing › Réseaux sociaux (30 nov. 2026, site v=431) — version rapide.
   Maxime : « on a mis l'onglet réseaux sociaux où ? il doit être dans marketing » → « ok oui tuile, on continue la
   version rapide ». L'onglet ouvre le Studio contenu des concessions (application à part, en essai avant son intégration
   complète dans ScanAutomax) : fiches des concessions, calendrier des publications Facebook et Instagram, Einstein qui
   rédige à partir d'un sujet, photos et vidéos, approbation, puis envoi en révision dans Metricool. Rien n'est publié
   tout seul. Mêmes personnes que le Générateur de contenu (direction et marketing). */
(function () {
  'use strict';
  var h = AMX.h;
  var STUDIO = 'https://claude.ai/artifact/LchJ1eMXCLgTu5Dusxbvr5';

  function perms() { return (AMX.session && AMX.session.perms) || {}; }
  function peutVoir() {
    var p = perms(), r = String(AMX.session && AMX.session.role || p.role || '').toLowerCase();
    return ['proprietaire', 'admin', 'gestionnaire', 'direction_ventes', 'direction_service', 'marketing'].indexOf(r) >= 0 || !!(p.gererUtilisateurs || p.gererAdmins);
  }

  function VueReseaux(conteneur) {
    conteneur.appendChild(h('div.entete-page', [
      h('div', [h('h1', { text: 'Réseaux sociaux' }),
        h('p.sous-titre', { text: 'Les publications Facebook et Instagram des concessions, préparées à l\'interne.' })])
    ]));
    var tuiles = AMX.tuilesSujets([
      { titre: 'Studio contenu des concessions', icone: 'marketing', couleur: 'bleu', href: STUDIO, ouvrir: 'Ouvrir le Studio',
        desc: 'Calendrier des publications, Einstein qui rédige à partir de votre sujet, photos et vidéos, approbation, puis envoi en révision dans Metricool.' }
    ]);
    var a = tuiles.querySelector('a.hub-tuile');
    if (a) { a.target = '_blank'; a.rel = 'noopener'; }
    conteneur.appendChild(tuiles);
    conteneur.appendChild(h('p.note', { text: 'Le Studio s\'ouvre dans un nouvel onglet, avec votre compte Claude. Rien n\'est publié tout seul : chaque publication est approuvée, puis envoyée en révision dans Metricool.' }));
  }

  AMX.reseaux = { peutVoir: peutVoir, studio: STUDIO };
  AMX.section('reseaux', {
    titre: 'Réseaux sociaux', icone: 'marketing', ordre: 38,
    visible: function () { return peutVoir(); },
    monter: function (conteneur) { return new VueReseaux(conteneur); }
  });
})();
