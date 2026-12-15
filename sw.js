/* Automax 2.0 — service worker du site (10 nov. 2026).
   Maxime : « comment est-ce qu'on peut le mettre sur Android ? » → le site s'installe comme une application
   (manifest.webmanifest : icône sur l'écran d'accueil, plein écran, raccourci « Scanner un NIV »).

   Ce fichier fait le moins possible, exprès :
   - il ne garde AUCUNE donnée (ni inventaire, ni ventes, ni jeton) : les données restent celles du serveur ;
   - il ne touche qu'à l'ouverture de la page principale (index.html) : le réseau d'abord, toujours ; seulement quand
     il n'y a pas de réseau du tout, il montre hors-ligne.html au lieu de la page d'erreur du navigateur ;
   - (15 déc.) les scripts et feuilles de style versionnés (?v=) sont gardés : voir FICHIERS ci-dessous ;
   - tout le reste (script.google.com, pont.html, vitrine/, service/, rh/, client/…) passe sans lui.
   Pour le retirer un jour : remplacer ce fichier par un service worker vide qui appelle self.registration.unregister(). */
var VERSION = 'amx-pwa-2';
/* 15 déc. 2026 (vitesse, Marc-André : « l'ouverture des notifications est très longue » ; Maxime : « règle la lenteur, trouve
   un autre moyen que le petit script ») : le site charge 82 scripts (7 Mo, 2 Mo compressés). Leur adresse porte leur version
   (assets/x.js?v=617) : le même nom ne change donc jamais de contenu. Ces fichiers-là (même site, paramètre v) sont gardés
   ici et servis tout de suite, sans réseau, à la prochaine ouverture (lien d'un texto ou d'un courriel). Une nouvelle
   version = une nouvelle adresse = relue au réseau ; l'ancienne copie du même fichier est alors effacée.
   Toujours aucune donnée gardée : seulement des scripts et des feuilles de style versionnés. */
var FICHIERS = 'amx-fichiers-1';
var HORS_LIGNE = 'hors-ligne.html';

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(VERSION)
      .then(function (c) { return c.addAll([HORS_LIGNE, 'assets/icones/icone-192.png']); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys()
      .then(function (noms) { return Promise.all(noms.filter(function (n) { return (n.indexOf('amx-pwa-') === 0 && n !== VERSION) || (n.indexOf('amx-fichiers-') === 0 && n !== FICHIERS); }).map(function (n) { return caches.delete(n); })); })
      .then(function () { return self.clients.claim(); })
  );
});

function estFichierVersionne(req) {
  if (req.method !== 'GET') return false;
  var url = new URL(req.url);
  return url.origin === self.location.origin && /\.(js|css)$/.test(url.pathname) && /(^|&)v=[^&]+/.test(url.search.slice(1));
}
function fichierVersionne(e) {
  var req = e.request;
  e.respondWith(caches.open(FICHIERS).then(function (c) {
    return c.match(req).then(function (trouve) {
      if (trouve) return trouve;
      return fetch(req).then(function (r) {
        if (r && r.ok && r.type === 'basic') {
          var copie = r.clone(), chemin = new URL(req.url).pathname;
          e.waitUntil(c.keys().then(function (ks) {
            return Promise.all(ks.filter(function (k) { var u = new URL(k.url); return u.pathname === chemin && k.url !== req.url; }).map(function (k) { return c.delete(k); }));
          }).then(function () { return c.put(req, copie); }).catch(function () {}));
        }
        return r;
      });
    });
  }).catch(function () { return fetch(req); }));
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (estFichierVersionne(req)) { fichierVersionne(e); return; }
  if (req.method !== 'GET' || req.mode !== 'navigate') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  var racine = new URL(self.registration.scope).pathname;          // ex. /inventaireus/
  if (url.pathname !== racine && url.pathname !== racine + 'index.html') return;
  e.respondWith(
    fetch(req).catch(function () {
      return caches.match(HORS_LIGNE).then(function (r) {
        return r || new Response('<meta charset="utf-8"><p style="font-family:sans-serif;padding:24px">Pas de connexion Internet. Réessayez dans un instant.</p>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
      });
    })
  );
});
