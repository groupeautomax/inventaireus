/* photos-envoi.js — aucune photo perdue (31 déc. 2026)
   Mesuré : 50 demandes d'évaluation sur 192 avaient moins de photos qu'annoncé (306 sur 1 584). L'envoi s'arrêtait quand
   l'écran se verrouillait ou que la page se fermait, et un seul échec abandonnait toutes les suivantes.
   Maintenant : chaque photo réduite est gardée sur l'appareil (IndexedDB) AVANT de partir, effacée quand le serveur l'a
   reçue, réessayée, et reprise à la prochaine ouverture du site par la même personne. `cle` = une par photo : le serveur ne
   l'ajoute pas deux fois (uploadPhoto, Api.gs).
   AMX.photosEnvoyer(vin, fichiers, { description, surAvance }) → { ok, attente, echecs, erreur }  (echecs = image illisible ou refusée) */
(function () {
  'use strict';
  var AMX = window.AMX = window.AMX || {};
  var BASE = 'amx_photos', TABLE = 'attente', EN_MEME_TEMPS = 3, ATTENTES = [2000, 6000], AGE_MAX = 14 * 86400000;
  var enCours = 0, enRoute = {}, eveil = null;

  /* ------------------------------ Le magasin ------------------------------ */
  function ouvrir() {
    return new Promise(function (res, rej) {
      if (!window.indexedDB) { rej(new Error('IndexedDB absent')); return; }
      var r = window.indexedDB.open(BASE, 1);
      r.onupgradeneeded = function () { r.result.createObjectStore(TABLE, { keyPath: 'cle' }); };
      r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); };
    });
  }
  function faire(mode, geste) {
    return ouvrir().then(function (db) {
      return new Promise(function (res, rej) {
        var t = db.transaction(TABLE, mode), r = geste(t.objectStore(TABLE));
        t.oncomplete = function () { db.close(); res(r && r.result); };
        t.onerror = t.onabort = function () { db.close(); rej(t.error); };
      });
    });
  }
  var magasin = AMX.photosMagasin = {
    garder: function (x) { return faire('readwrite', function (s) { return s.put(x); }); },
    effacer: function (cle) { return faire('readwrite', function (s) { return s.delete(cle); }); },
    tout: function () { return faire('readonly', function (s) { return s.getAll(); }); }
  };
  var muet = function () {};

  function reduire(fichier) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(fichier), img = new Image();
      img.onload = function () {
        try {
          var k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
          c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          URL.revokeObjectURL(url);
          res(c.toDataURL('image/jpeg', 0.82).replace(/^data:image\/jpeg;base64,/, ''));
        } catch (e) { rej(e); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error('Image illisible')); };
      img.src = url;
    });
  }
  function nouvelleCle() {
    var a = new Uint8Array(12); (window.crypto || window.msCrypto).getRandomValues(a);
    return 'w' + Date.now().toString(36) + [].map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
  }

  /* ------------------------------ L'envoi ------------------------------ */
  function debut() {   /* l'écran ne se verrouille pas pendant l'envoi (iPhone : iOS 16.4 et plus) */
    enCours++;
    if (enCours === 1 && navigator.wakeLock && navigator.wakeLock.request) navigator.wakeLock.request('screen').then(function (v) { if (enCours) eveil = v; else v.release(); }).catch(muet);
  }
  function fin() { enCours--; if (!enCours && eveil) { eveil.release().catch(muet); eveil = null; } }
  function attendre(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  /** Envoie une photo gardée ; trois essais. Rend 'ok', 'attente' (repartira) ou { refus }. */
  function envoyerUne(x) {
    if (enRoute[x.cle]) return Promise.resolve('attente');
    enRoute[x.cle] = 1;
    var essai = function (i) {
      return AMX.post({ action: 'uploadPhoto', vin: x.vin, angle: '', description: x.description || '', montant: '', imageBase64: x.b64, mimeType: 'image/jpeg', cle: x.cle }, { delai: 120000 }).then(function (r) {
        if (r && r.refuse && r.code !== 'temporaire' && r.code !== 'jeton') return { refus: r.erreur || 'Refusée par le serveur' };
        if (!r || r.ok === false || r.refuse) throw new Error((r && (r.erreur || r.message)) || 'Pas de réponse');
        return 'ok';
      }).catch(function () { return i < ATTENTES.length ? attendre(ATTENTES[i]).then(function () { return essai(i + 1); }) : 'attente'; });
    };
    return essai(0).then(function (e) {
      delete enRoute[x.cle];
      return e === 'attente' ? e : magasin.effacer(x.cle).catch(muet).then(function () { return e; });
    });
  }
  function lot(liste, travail) {   /* trois à la fois ; un échec n'arrête jamais les suivantes */
    var i = 0, un = function () { return i < liste.length ? travail(liste[i++]).then(un) : Promise.resolve(); }, p = [];
    for (var k = 0; k < EN_MEME_TEMPS; k++) p.push(un());
    return Promise.all(p);
  }

  AMX.photosEnvoyer = function (vin, fichiers, opts) {
    opts = opts || {}; vin = String(vin || '').trim().toUpperCase();
    var bilan = { ok: 0, attente: 0, echecs: 0, erreur: '' }, pretes = [], faites = 0, total = fichiers.length;
    var avance = function () { faites++; if (opts.surAvance) opts.surAvance(faites, total); };
    debut();
    /* D'abord tout garder sur l'appareil (quelques secondes), ensuite envoyer. */
    var garder = [].slice.call(fichiers).reduce(function (p, f, n) {
      return p.then(function () { return AMX.photosReduire(f); }).then(function (b64) {
        var x = { cle: nouvelleCle(), vin: vin, description: opts.description || '', courriel: (AMX.session && AMX.session.courriel) || '', b64: b64, le: Date.now(), ordre: n };
        return magasin.garder(x).then(function () { x.garde = true; }).catch(muet).then(function () { pretes.push(x); });
      }).catch(function (e) { bilan.echecs++; bilan.erreur = (e && e.message) || 'Image illisible'; avance(); });
    }, Promise.resolve());
    return garder.then(function () {
      return lot(pretes, function (x) {
        return envoyerUne(x).then(function (e) {
          if (e === 'ok') bilan.ok++;
          else if (e === 'attente' && x.garde) bilan.attente++;
          else { bilan.echecs++; bilan.erreur = (e && e.refus) || 'Pas de réponse du serveur'; }
          avance();
        });
      });
    }).then(function () { fin(); if (AMX.photosOublier) AMX.photosOublier(vin); return bilan; }, function (err) { fin(); throw err; });
  };
  AMX.photosReduire = reduire;
  /** Le message à montrer après un envoi. */
  AMX.photosPhrase = function (b, suite) {
    var s = function (n) { return n > 1 ? 's' : ''; }, t = [];
    if (b.ok) t.push(b.ok + ' photo' + s(b.ok) + ' ' + (suite || 'jointe') + s(b.ok));
    if (b.attente) t.push(b.attente + ' photo' + s(b.attente) + ' en attente : ' + (b.attente > 1 ? 'elles partiront' : 'elle partira') + ' à la prochaine ouverture du site sur cet appareil');
    if (b.echecs) t.push(b.echecs + ' photo' + s(b.echecs) + ' pas envoyée' + s(b.echecs) + ' (' + b.erreur + ')');
    return t.join(' · ');
  };

  /** Reprend ce qui attend : à l'ouverture du site, au retour du réseau, au retour sur la page. */
  AMX.photosReprendre = function () {
    var moi = (AMX.session && AMX.session.courriel) || '';
    if (!moi || enCours) return Promise.resolve(0);
    var travail = function () {
      return magasin.tout().then(function (l) {
        l = (l || []).filter(function (x) { return !enRoute[x.cle]; });
        l.filter(function (x) { return Date.now() - x.le > AGE_MAX; }).forEach(function (x) { magasin.effacer(x.cle).catch(muet); });
        l = l.filter(function (x) { return x.courriel === moi && Date.now() - x.le <= AGE_MAX; }).sort(function (a, b) { return a.le - b.le || a.ordre - b.ordre; });
        if (!l.length || enCours) return 0;
        var n = 0, vins = {};
        debut();
        return lot(l, function (x) { return envoyerUne(x).then(function (e) { if (e === 'ok') { n++; vins[x.vin] = 1; } }); }).then(function () {
          fin();
          Object.keys(vins).forEach(function (v) { if (AMX.photosOublier) AMX.photosOublier(v); });
          if (n && AMX.toast) AMX.toast(n + ' photo' + (n > 1 ? 's' : '') + ' en attente envoyée' + (n > 1 ? 's' : ''), 'ok');
          return n;
        });
      });
    };
    /* Deux onglets ouverts : un seul reprend. */
    var p = navigator.locks && navigator.locks.request ? navigator.locks.request('amx-photos', { ifAvailable: true }, function (v) { return v ? travail() : 0; }) : travail();
    return p.catch(function () { return 0; });
  };
  if (window.addEventListener) {
    window.addEventListener('beforeunload', function (e) { if (enCours) { e.preventDefault(); e.returnValue = ''; } });
    window.addEventListener('online', function () { AMX.photosReprendre(); });
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') setTimeout(AMX.photosReprendre, 3000); });
    setTimeout(AMX.photosReprendre, 10000);   /* après le démarrage de l'accueil */
  }
})();
