/* Règles d'usine GM : calcule ce qui s'ajoute, ce qui s'enlève, ce qui est bloqué et le PDSF. Aucun prix ici : les données viennent du script. */
(function (racine) {
  'use strict';
  function sa(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  var UNIQUES = { couleur: 1, interieur: 1, moteur: 1, roue: 1, roueopl: 1, pneu: 1, pneuav: 1, pneuar: 1, marchepied: 1, bache: 1, siegeav: 1, places: 1, rangee2: 1, pont: 1, pnbv: 1 };
  var CLASSES = { MP: ['marchepied'], MPO: ['marchepied', 1], CMO: ['cachemoyeu', 1], VRO: ['verrou', 1], ERO: ['ecrou', 1], DPO: ['plancher', 1], TPO: ['tapis', 1], BAC: ['bache'], R: ['roue'], RO: ['roue', 1] };
  /* « A&(B|!C) » → arbre */
  function analyser(t) {
    var i = 0, j = String(t || '').match(/[&|!()]|[^&|!()\s]+/g) || [];
    function ou() { var l = [et()]; while (j[i] === '|') { i++; l.push(et()); } return l.length > 1 ? { o: l } : l[0]; }
    function et() { var l = [un()]; while (j[i] === '&') { i++; l.push(un()); } return l.length > 1 ? { e: l } : l[0]; }
    function un() { var x = j[i++], r; if (x === '!') return { n: un() }; if (x === '(') { r = ou(); i++; return r; } if (!x || /[&|)]/.test(x)) throw new Error('Règle illisible : ' + t); return { a: x }; }
    var r = j.length ? ou() : null; if (i < j.length) throw new Error('Règle illisible : ' + t); return r;
  }
  function Moteur(g, version, options) {
    var O = g.opts, V = version, peg = V.peg, parc = !!(options && options.parc), F = {}, memo = {};
    (V.f || []).forEach(function (x) { F[x] = 1; }); if (parc) F['@PARC'] = 1;
    var nomV = ' ' + sa(((g.noms || {})[peg] || '') + ' ' + V.n).replace(/[^a-z0-9]+/g, ' ') + ' ';
    function nomme(x) {
      var n = sa(x).replace(/_/g, ' '), i = nomV.indexOf(' ' + n + ' '); if (i < 0) return false;
      var s = nomV.slice(i + n.length + 2); if (/^(ultimate|haut de gamme|distinctif|exclusive)/.test(s)) return false;
      return !(n === 'trail boss' && /custom trail boss/.test(nomV) && !/custom/.test(n));
    }
    var CO = {}, IN = {}; (g.couleurs || []).forEach(function (q) { CO[q.c] = q; }); (g.interieurs || []).forEach(function (q) { if (q.v.indexOf(peg) >= 0 || !q.v.length) (IN[q.c] = IN[q.c] || []).push(q); });
    function regles(c) {
      if (memo[c]) return memo[c];
      var x = O[c], l = [], ids = ((x && x.r) || {})[peg] || [];
      if (CO[c]) ids = ids.concat(CO[c].r || []); (IN[c] || []).forEach(function (q) { ids = ids.concat(q.r || []); });
      ids.forEach(function (i, k) {
        if (ids.indexOf(i) !== k) return; var t = g.regles[i], ty = t.charAt(0), s = t.slice(2), si = null, p = s.indexOf(' ~ ');
        if (ty === 'N') { l.push({ t: 'N', texte: s }); return; }
        if (ty === 'G') { var m = s.split(' > '); l.push({ t: 'G', si: analyser(m[0]), fait: m[1].split(' ') }); return; }
        if (p >= 0) { si = analyser(s.slice(p + 3)); s = s.slice(0, p); }
        l.push(ty === 'C' || ty === 'T' ? { t: ty, l: s.split(','), si: si } : { t: ty, e: analyser(s), si: si });
      });
      return (memo[c] = l);
    }
    function etat(c) {
      var x = O[c]; if (CO[c]) return 'A'; if (IN[c]) return 'A'; if (!x) return '--';
      if (!g.guide || V.sr) return x.p ? 'A' : '--'; if (x.hg) return '--'; return ((x.e || {})[peg]) || '--';
    }
    var fixe = function (a) { return /^[@]|^[VN]:/.test(a) || (a.length > 3 && !/^#|^K:/.test(a)) || ((a === 'R05' || a === 'R04') && !O[a]); };
    function atome(a, S, moi, hors) {
      if (S.has(a)) return true;
      if (a.charAt(0) === '@') return !!F[a];
      if (a.slice(0, 2) === 'V:') return a.slice(2) === peg;
      if (a.slice(0, 2) === 'N:') return nomme(a.slice(2));
      if (a.slice(0, 2) === 'K:') return Array.from(S).some(function (c) { return CO[c] && sa(CO[c].n).indexOf(a.slice(2).replace(/_/g, ' ')) >= 0; });
      if (a.charAt(0) === '#') return Array.from(S).some(function (c) { return c !== moi && estClasse(c, a.slice(1)) && !(hors && moi && lies(c, moi)); });
      if (a === 'SRW' && !O.SRW) return !F['@RJ']; if (a === 'DZW' && !O.DZW) return !!F['@RJ'];
      if (a === 'R05' && !O.R05) return !!F['@RJ']; if (a === 'R04' && !O.R04) return !!F['@RS'];
      if (a.length > 3) return new RegExp('^' + a.replace(/^K/, '.K').replace(/^\*/, '').replace(/\*/g, '.*') + '$').test(V.code);
      return a === peg;
    }
    function estClasse(c, k) {
      var x = O[c]; if (k === 'INOIR') return !!IN[c] && /noir/.test(sa(IN[c][0].n)); if (!x) return false;
      if (k === 'PTT') return !!x.tt; if (k === 'ZW') return /^ZW/.test(c); if (k === 'PROJ') return /^projecteur/.test(sa(x.n)); if (k === 'PEFS') return false;
      var m = /^R(\d\d)([OE]?)$/.exec(k); if (m) return x.k === 'roue' && x.po === Number(m[1]) && (m[2] !== 'O' || !!x.opl) && (m[2] !== 'E' || !x.opl);
      var q = CLASSES[k]; return !!q && x.k === q[0] && (!q[1] || !!x.opl);
    }
    function vrai(n, S, moi, hors) { return !n ? true : n.a ? atome(n.a, S, moi, hors) : n.n ? !vrai(n.n, S, moi, hors) : n.o ? n.o.some(function (x) { return vrai(x, S, moi, hors); }) : n.e.every(function (x) { return vrai(x, S, moi, hors); }); }
    /* 1 vrai, 0 faux, -1 dépend des options */
    function selonModele(n) {
      if (!n) return 1; if (n.a) return fixe(n.a) ? (atome(n.a, new Set()) ? 1 : 0) : -1; if (n.n) { var r = selonModele(n.n); return r < 0 ? -1 : 1 - r; }
      var l = (n.o || n.e).map(selonModele); if (n.o) return l.indexOf(1) >= 0 ? 1 : l.indexOf(-1) >= 0 ? -1 : 0; return l.indexOf(0) >= 0 ? 0 : l.indexOf(-1) >= 0 ? -1 : 1;
    }
    function actif(r, S) { return !r.si || vrai(r.si, S); }
    function de(c, t) { return regles(c).filter(function (r) { return r.t === t; }); }
    /* Livrable pour cette version, avant tout choix */
    function livrable(c) {
      var e = etat(c); if (e === '--' || !e) return false;
      if (regles(c).some(function (r) { if (r.si && selonModele(r.si) !== 1) return false; return (r.t === 'E' && selonModele(r.e) === 0) || (r.t === 'X' && selonModele(r.e) === 1); })) return false;
      var s = de(c, 'S'); return !s.length || s.some(function (r) { return selonModele(r.e) !== 0; }) || de(c, 'L').some(function (r) { return selonModele(r.e) !== 0; });
    }
    var codes = Object.keys(O).concat(Object.keys(CO), Object.keys(IN)).filter(function (c, i, l) { return l.indexOf(c) === i; });
    var LIV = new Set(codes.filter(livrable));
    /* Une option qui exige une option jamais offerte ici n'est pas offerte non plus */
    function possible(n) {
      if (n.a) { if (fixe(n.a)) return !!atome(n.a, new Set()); if (n.a.charAt(0) === '#') return codes.some(function (y) { return LIV.has(y) && estClasse(y, n.a.slice(1)); }); if (/:/.test(n.a)) return true; return LIV.has(n.a); }
      if (n.n) return selonModele(n.n) !== 1; return n.o ? n.o.some(possible) : n.e.every(possible);
    }
    for (var fini = false; !fini;) {
      fini = true;
      Array.from(LIV).forEach(function (c) {
        if (de(c, 'L').some(function (r) { return possible(r.e); })) return; var R = regles(c), ok = function (r) { return !r.si || selonModele(r.si) === 1; }, s = R.filter(function (r) { return r.t === 'S' && ok(r); });
        if (/^(S|■|□)$/.test(etat(c))) return;
        if (R.some(function (r) { return r.t === 'E' && ok(r) && !possible(r.e); }) || (s.some(function (r) { return r.t === 'S'; }) && !s.some(function (r) { return possible(r.e); }))) { LIV.delete(c); fini = false; }
      });
    }
    var BASE = codes.filter(function (c) { return /^(S|■|□)$/.test(etat(c)) && LIV.has(c) && serie(c); });
    function serie(c) { var l = regles(c).filter(function (r) { return /[OAV]/.test(r.t) && selonModele(r.e) >= 0; }); return !l.length || l.some(function (r) { return selonModele(r.e) === 1; }); }
    function cat(c) { return CO[c] ? 'couleur' : IN[c] ? 'interieur' : (O[c] || {}).k === 'roue' && O[c].opl ? 'roueopl' : (O[c] || {}).k || ''; }
    var autos = codes.filter(function (c) { return LIV.has(c) && !CO[c] && !IN[c] && regles(c).some(function (r) { return r.t === 'A'; }); });
    var OBLIGES = codes.filter(function (c) { return LIV.has(c) && regles(c).some(function (r) { return r.t === 'O'; }); });
    /* Équipement complet : base + choix + ce que ces choix comprennent */
    function complet(choix) {
      var S = new Set(BASE), dans = {}, n = 0, avant, retires = {};
      var poser = function (c, par) {
        var k = cat(c); if (UNIQUES[k]) Array.from(S).forEach(function (y) { if (y !== c && cat(y) === k && !lies(c, y) && choix.indexOf(y) < 0) { S.delete(y); delete dans[y]; } });
        S.add(c); if (par) dans[c] = par;
      };
      choix.forEach(function (c) { poser(c); });
      var bannir = function () { choix.forEach(function (c) { Array.from(S).forEach(function (y) { if (choix.indexOf(y) >= 0 || UNIQUES[cat(y)]) return; if (heurte(c, y, S)) { S.delete(y); delete dans[y]; retires[y] = 1; } }); }); };
      do {
        avant = Array.from(S).sort().join(); retires = {};
        Array.from(S).forEach(function (c) {
          regles(c).forEach(function (r) {
            if (!S.has(c)) return;
            if (r.t === 'T' && actif(r, S) && choix.indexOf(c) >= 0) r.l.forEach(function (y) { if (choix.indexOf(y) < 0) retires[y] = 1; });
            if (r.t === 'P' && vrai(r.e, S, c) && choix.indexOf(c) < 0) retires[c] = 1;
            if (r.t === 'G' && vrai(r.si, S)) r.fait.forEach(function (f) { var y = f.slice(1); if (f.charAt(0) === '-' && choix.indexOf(y) < 0) retires[y] = 1; if (f.charAt(0) === '+' && O[y] && !retires[y]) poser(y, c); });
          });
        });
        bannir(); Object.keys(retires).forEach(function (y) { S.delete(y); delete dans[y]; });
        Array.from(S).forEach(function (c) { if (choix.indexOf(c) >= 0 || dans[c]) de(c, 'C').forEach(function (r) { if (actif(r, S)) r.l.forEach(function (y) { if (O[y] && !retires[y] && !S.has(y) && !occupe(y)) poser(y, c); }); }); });
        autos.forEach(function (c) {
          if (S.has(c) || retires[c] || occupe(c)) return;
          var r = regles(c).filter(function (q) { return q.t === 'A' && actif(q, S) && vrai(q.e, S, c); })[0]; if (!r || bloque(c, S)) return;
          var par = Array.from(S).filter(function (y) { return choix.indexOf(y) >= 0 && JSON.stringify(r.e).indexOf('"' + y + '"') >= 0; })[0]; poser(c, par || '*');
        });
        choix.forEach(function (c) { if (!dans[c]) { var T = new Set(S); T.delete(c); var q = regles(c).filter(function (r) { return r.t === 'A' && actif(r, T) && vrai(r.e, T, c); })[0], p = q ? choix.filter(function (y) { return y !== c && dans[y] !== c && nomme2(q.e, y); })[0] : choix.filter(function (y) { return y !== c && dans[y] !== c && de(y, 'C').some(function (r) { return actif(r, S) && r.l.indexOf(c) >= 0; }); })[0]; if (p) dans[c] = p; } });
        Object.keys(dans).forEach(function (c) { var p = dans[c]; if (choix.indexOf(c) >= 0) return; if (p !== '*' && !S.has(p)) { S.delete(c); delete dans[c]; } });
      } while (avant !== Array.from(S).sort().join() && ++n < 12);
      function occupe(c) { var k = cat(c); return !!UNIQUES[k] && choix.some(function (y) { return y !== c && cat(y) === k && !lies(c, y); }); }
      return { S: S, dans: dans };
    }
    function bloque(c, S) { return regles(c).some(function (r) { return r.t === 'X' && actif(r, S) && vrai(r.e, S, c, true); }); }
    function heurte(c, y, S) { var T = new Set(S); T.add(c); T.add(y); var U = new Set(T); U.delete(y); var W = new Set(T); W.delete(c); return (bloque(c, T) && !bloque(c, U)) || (bloque(y, T) && !bloque(y, W)); }
    /* Avec quoi c ne va pas, parmi S (dans les deux sens) */
    function conflits(c, S) {
      return Array.from(S).filter(function (y) {
        if (y === c) return false; if (cat(c) === 'pnbv' || cat(y) === 'pnbv') return false; if (UNIQUES[cat(c)] && cat(y) === cat(c)) return !lies(c, y);
        if (IN[c] && cat(y) === 'siegeav') return !siegeOk(c, y); if (IN[y] && cat(c) === 'siegeav') return !siegeOk(y, c);
        if (CO[c] && IN[y]) return !couleurOk(c, y); if (IN[c] && CO[y]) return !couleurOk(y, c);
        var T = new Set(S); T.add(c); var U = new Set(T); U.delete(y); var W = new Set(T); W.delete(c);
        return (bloque(c, T) && !bloque(c, U)) || (bloque(y, T) && !bloque(y, W)) || interdit(c, y, T) || interdit(y, c, T);
      });
    }
    function lies(a, b) { return cite(a, b) || cite(b, a); }
    function cite(a, b) { if (((O[a] || {}).p || []).some(function (q) { return q[2] && ('&' + q[2].replace(/[|()]/g, '&') + '&').indexOf('&' + b + '&') >= 0; })) return true; return regles(a).some(function (r) { return /[ESLA]/.test(r.t) && JSON.stringify(r.e).indexOf('"a":"' + b + '"') >= 0 && !(JSON.stringify(r.e).indexOf('"n":') >= 0) || (r.t === 'C' && r.l.indexOf(b) >= 0); }); }
    function nomme2(e, y) { return JSON.stringify(e).indexOf('"a":"' + y + '"') >= 0; }
    function interdit(a, b, S) { return de(a, 'G').some(function (r) { return r.fait.indexOf('x' + b) >= 0 && vrai(r.si, S); }); }
    function sieges(i) { return IN[i].map(function (q) { return q.siege; }).filter(function (s, k, l) { return s && LIV.has(s) && cat(s) === 'siegeav' && l.indexOf(s) === k; }); }
    function siegeOk(i, s) { var l = sieges(i); return !l.length || l.indexOf(s) >= 0; }
    function couleurOk(c, i) { return IN[i].some(function (q) { return CO[c].avec.indexOf(q.n) >= 0; }); }
    /* Ce qui manque à c : [[a, b], [d]] = (a ou b) et d ; null = impossible */
    function manque(c, S, dans) {
      if (dans && dans[c]) return []; var l = [], s = de(c, 'S').filter(function (r) { return actif(r, S); }), autre = de(c, 'L');
      if (autre.some(function (r) { return actif(r, S) && vrai(r.e, S, c); })) return l;
      de(c, 'E').forEach(function (r) { if (actif(r, S) && !vrai(r.e, S, c)) l.push(r.e); });
      if (s.length && !s.some(function (r) { return vrai(r.e, S, c); })) l.push(s.length > 1 ? { o: s.map(function (r) { return r.e; }) } : s[0].e);
      if (l.length && autre.length) l = [{ o: [l.length > 1 ? { e: l } : l[0]].concat(autre.map(function (r) { return r.e; })) }];
      if (IN[c]) { var sg = sieges(c); if (sg.length && !sg.some(function (y) { return S.has(y); })) l.push({ o: sg.map(function (y) { return { a: y }; }) }); }
      var kc = cat(c), po = (O[c] || {}).po, memes, P = Array.from(S);
      if ((kc === 'roue' || kc === 'roueopl') && po && !(kc === 'roue' && P.some(function (y) { return cat(y) === 'roueopl'; }))) {
        memes = codes.filter(function (y) { return LIV.has(y) && cat(y) === 'pneu' && O[y].po === po; });
        if (memes.length && !memes.some(function (y) { return S.has(y); })) l.push({ o: memes.map(function (y) { return { a: y }; }) });
      }
      if (kc === 'pneu' && po && P.some(function (y) { return cat(y) === 'roue' && O[y].po; }) && !P.some(function (y) { return /^roue/.test(cat(y)) && O[y].po === po; })) {
        memes = codes.filter(function (y) { return LIV.has(y) && cat(y) === 'roue' && O[y].po === po; }); if (memes.length) l.push({ o: memes.map(function (y) { return { a: y }; }) });
      }
      P.forEach(function (y) {
        var ky = cat(y); if (!/^(moteur|roue|pneu|siegeav|rangee2|places)$/.test(ky) || ky === kc || !heurte(c, y, S)) return;
        l.push({ o: codes.filter(function (z) { return z !== y && LIV.has(z) && cat(z) === ky && !heurte(c, z, S); }).map(function (z) { return { a: z }; }) });
      });
      if (S.has(c)) Array.from(S).forEach(function (y) { de(y, 'G').forEach(function (r) { if (y === c && vrai(r.si, S)) r.fait.forEach(function (f) { if (f.charAt(0) === '!') { var q = analyser(f.slice(1).replace(/\//g, '|')); if (!vrai(q, S)) l.push(q); } }); }); });
      return l;
    }
    /* Façons de remplir une exigence : liste de listes de codes à ajouter */
    function facons(n, S, moi) {
      if (vrai(n, S, moi)) return [[]]; if (n.n) return [];
      if (n.a) { if (fixe(n.a)) return []; if (n.a.charAt(0) === '#') return codes.filter(function (c) { return c !== moi && LIV.has(c) && estClasse(c, n.a.slice(1)); }).map(function (c) { return [c]; }); return LIV.has(n.a) ? [[n.a]] : []; }
      if (n.o) return n.o.reduce(function (t, x) { return t.concat(facons(x, S, moi)); }, []);
      return n.e.reduce(function (t, x) { var f = facons(x, S, moi), r = []; t.forEach(function (a) { f.forEach(function (b) { if (r.length < 60) r.push(a.concat(b.filter(function (y) { return a.indexOf(y) < 0; }))); }); }); return r; }, [[]]);
    }
    /* a dit tout ce que b dit (2500 dit « 2500 ou 3500 », 1LT dit « 1LT ou 1LZ ») */
    function morceaux(t) { return !t ? [] : t.split('&').map(function (z) { var non = z.charAt(0) === '!'; return { non: non, l: z.replace(/^!/, '').replace(/[()]/g, '').split('|') }; }); }
    function precise(a, b) { var A = morceaux(a); return morceaux(b).every(function (y) { return A.some(function (x) { if (x.non !== y.non) return false; var p = x.non ? y.l : x.l, q = x.non ? x.l : y.l; return p.every(function (z) { return q.indexOf(z) >= 0; }); }); }); }
    function prixDe(c, S) {
      var x = O[c], p = x && x.p; if (!p) return CO[c] || IN[c] ? { v: 0 } : { v: null };
      var l = p.filter(function (q) { return q[2] !== null && (!q[2] || vrai(analyser(q[2]), S, c)); }), v = l.map(function (q) { return q[0]; }).filter(function (y, i, t) { return t.indexOf(y) === i; });
      if (v.length === 1 && !(p.length > 1 && p.some(function (q) { return q[2] === null; }) && !l.length)) return { v: v[0], c: l[0][1] };
      /* Deux prix possibles : la ligne qui reprend toutes les conditions des autres, avec une de plus, est la plus précise */
      if (v.length > 1) { var fin = l.filter(function (a) { return l.every(function (b) { return b === a || b[0] === a[0] || (precise(a[2], b[2]) && !precise(b[2], a[2])); }); }); if (fin.length && fin.every(function (a) { return a[0] === fin[0][0]; })) return { v: fin[0][0], c: fin[0][1] }; }
      return { v: null, choix: p.map(function (q) { return q[0]; }).filter(function (y, i, t) { return t.indexOf(y) === i; }) };
    }
    function chiffrer(choix) {
      var X = complet(choix), t = V.pdsf, inconnus = [], lignes = [];
      choix.forEach(function (c) { if (X.dans[c] || BASE.indexOf(c) >= 0) return; var p = prixDe(c, X.S); if (p.v === null) inconnus.push(c); else t += p.v; lignes.push({ code: c, prix: p.v, choix: p.choix, cout: p.c }); });
      return { total: t, inconnus: inconnus, lignes: lignes, S: X.S, dans: X.dans };
    }
    /* Ajouter c : { choix, ajoute, enleve } ou { demander: [[…],[…]] } ou { impossible: raison } */
    function ajouter(choix, c, extra) {
      if (!LIV.has(c)) return { impossible: 'Pas offert sur cette version.' };
      var ne = [c].concat(extra || []), L = choix.slice(), i;
      var mettre = function (x) { var X = complet(L); conflits(x, X.S).forEach(function (y) { var p = L.indexOf(y); if (p >= 0 && ne.indexOf(y) < 0) L.splice(p, 1); else { var d = X.dans[y]; if (d && d !== '*' && ne.indexOf(d) < 0 && !UNIQUES[cat(y)]) { p = L.indexOf(d); if (p >= 0) L.splice(p, 1); } } }); if (L.indexOf(x) < 0) L.push(x); };
      ne.forEach(mettre);
      for (i = 0; i < 12; i++) {
        var X = complet(L), m = null, qui;
        for (var k = 0; k < ne.length && !m; k++) { var l = manque(ne[k], X.S, X.dans); if (l.length) { m = l[0]; qui = ne[k]; } }
        if (!m) { /* deux équipements compris du même genre : lequel ? */
          var ju = {}, no = X.S; autos.forEach(function (z) { var kz = cat(z); if (UNIQUES[kz] && kz !== 'pnbv' && kz !== 'pont' && !bloque(z, new Set(Array.from(no).filter(function (y) { return cat(y) !== kz; }))) && regles(z).some(function (r) { return r.t === 'A' && r.e.a && ne.indexOf(r.e.a) >= 0 && actif(r, no) || (r.t === 'A' && r.e.o && r.e.o.some(function (q) { return ne.indexOf(q.a) >= 0; }) && actif(r, no)); })) (ju[kz] = ju[kz] || []).push(z); });
          var kj = Object.keys(ju).filter(function (kz) { return ju[kz].length > 1 && !ju[kz].some(function (z) { return L.indexOf(z) >= 0; }); })[0];
          if (kj) return { demander: ju[kj].map(function (z) { return [z]; }), pour: c, extra: ne.slice(1), compris: true };
          var sp = ne.filter(function (z) { return !X.dans[z] && O[z] && O[z].p && O[z].p.length && prixDe(z, X.S).v === null && O[z].p.every(function (q) { return q[2]; }); })[0], fp = [];
          if (sp) O[sp].p.forEach(function (q) { var e = analyser(q[2]); if (e.a || e.o || e.e) facons(e, X.S, sp).forEach(function (w) { if (w.length && w.length < 3 && w.every(function (y) { return !conflits(y, new Set(ne)).length; }) && !fp.some(function (v) { return v.join() === w.join(); })) fp.push(w); }); });
          if (fp.length > 1 && fp.length < 9) return { demander: fp, pour: sp, extra: ne.slice(1) }; if (fp.length === 1) { fp[0].forEach(function (y) { ne.push(y); mettre(y); }); continue; }
          var ob = OBLIGES.filter(function (z) { return !X.S.has(z) && ne.indexOf(z) < 0 && de(z, 'O').some(function (r) { return actif(r, X.S) && vrai(r.e, X.S, z); }) && !conflits(z, X.S).length && !manque(z, X.S, X.dans).length && !Array.from(X.S).some(function (y) { return de(y, 'E').some(function (r) { return nomme2(r.e, z) && JSON.stringify(r.e).indexOf('"o"') >= 0 && vrai(r.e, X.S, y); }); }); })[0];
          if (ob) { ne.push(ob); mettre(ob); continue; }
          break;
        }
        var f = facons(m, X.S, qui).filter(function (z) { return z.length && z.every(function (y) { return !conflits(y, new Set(ne)).length; }); });
        f = f.filter(function (z, a) { return !f.some(function (w, b) { return b !== a && w.length < z.length && w.every(function (y) { return z.indexOf(y) >= 0; }); }) && f.findIndex(function (w) { return w.slice().sort().join() === z.slice().sort().join(); }) === a; });
        if (!f.length) return { impossible: 'Ce choix exige une option qui n\'est pas offerte ici.', exige: m };
        if (f.length > 1) return { demander: f, pour: qui, extra: ne.slice(1) };
        f[0].forEach(function (y) { ne.push(y); mettre(y); });
      }
      /* les autres choix doivent encore tenir */
      for (i = 0; i < 12; i++) { var Y = complet(L), mal = L.filter(function (x) { return ne.indexOf(x) < 0 && (manque(x, Y.S, Y.dans).length || conflits(x, Y.S).some(function (y) { return ne.indexOf(y) >= 0 || (Y.dans[y] && Y.dans[y] !== '*'); })); }); if (!mal.length) break; L = L.filter(function (x) { return mal.indexOf(x) < 0; }); }
      var fin = complet(L), dur = ne.filter(function (x) { return conflits(x, fin.S).some(function (y) { return ne.indexOf(y) >= 0; }) || !fin.S.has(x); }); if (dur.length) return { impossible: 'Ces options ne vont pas ensemble.', codes: ne };
      return bilan(choix, L);
    }
    function enlever(choix, c) {
      var L = choix.filter(function (x) { return x !== c; }), i;
      for (i = 0; i < 12; i++) { var X = complet(L), mal = L.filter(function (x) { return manque(x, X.S, X.dans).length; }); if (!mal.length) break; L = L.filter(function (x) { return mal.indexOf(x) < 0; }); }
      return bilan(choix, L);
    }
    function bilan(a, b) { return { choix: b, ajoute: b.filter(function (x) { return a.indexOf(x) < 0; }), enleve: a.filter(function (x) { return b.indexOf(x) < 0; }) }; }
    return { livrables: LIV, base: BASE, complet: complet, horsVersion: function (c) { var p = (O[c] || {}).p; return !!p && p.every(function (q) { return q[2] && selonModele(analyser(q[2])) === 0; }); }, compris: function (c) { return de(c, 'A').length > 0; }, parc: function (c) { return regles(c).some(function (r) { return r.t === 'E' && JSON.stringify(r.e).indexOf('@PARC') >= 0; }); }, chiffrer: chiffrer, ajouter: ajouter, enlever: enlever, prixDe: prixDe, cat: cat, etat: etat, conflits: conflits, manque: manque, couleurs: CO, interieurs: IN, couleurOk: couleurOk,
      notes: function (c) { return de(c, 'N').map(function (r) { return r.texte; }); }, nom: function (c) { var x = O[c] || {}; return x.np || x.n || (CO[c] && CO[c].n) || (IN[c] && IN[c][0].n) || c; } };
  }
  racine.AMXNeuf = { Moteur: Moteur, analyser: analyser };
})(typeof window !== 'undefined' ? window : this);
/* ------------------------------------------------------------ L'écran « Bâtir une unité neuve » (28 déc. 2026)
   Prix, options et règles : documents officiels de GM, copiés dans le script (gs/DeskingNeuf.gs), jamais dans ce fichier public.
   Rien ne part chez GM, sauf l'adresse de l'image (couleur et options, aucun renseignement sur le client). */
(function (racine) {
  'use strict';
  var A = racine.AMX, I = A && A.desking && A.desking.interne, N = racine.AMXNeuf; if (!I || !I.Vue || !N || !I.Vue.prototype.batirMain) return;
  var h = A.h, P0 = I.Vue.prototype, nombre = I.nombre, norm = I.norm, arg = I.arg, LISTE = null, GAMMES = {};
  var CGI = { CHEVROLET: 'chevrolet', GMC: 'gmc', BUICK: 'buick', CADILLAC: 'cadillac' };
  var CHOIX = [['moteur', 'Moteur'], ['couleur', 'Couleur extérieure'], ['interieur', 'Intérieur'], ['roue', 'Roues d\'usine'], ['pneu', 'Pneus'], ['siegeav', 'Sièges avant'], ['places', 'Nombre de places'], ['rangee2', 'Deuxième rangée']];
  var GROUPES = [['Groupes d’équipements', 'Groupes d\'options'], ['Interior', 'Intérieur'], ['Exterior', 'Extérieur'], ['Mécanique', 'Mécanique'], ['', 'Autres options'], ['opl', 'Accessoires GM posés par la concession'], ['parc', 'Options de parc']];

  function reference() { var s = 'ABCDEFGHJKLMNPRSTUVWXYZ0123456789', r = 'BATNEUF0'; for (var i = 0; i < 9; i++) r += s.charAt(Math.floor(Math.random() * s.length)); return r; }
  function lire(p) { return A.get(Object.assign({ desking: 'neuf' }, p), { discret: true, secours: false, delai: 60000 }).then(function (r) { if (!r || r.ok === false) throw new Error((r && r.erreur) || 'Les prix GM ne répondent pas.'); return r; }); }
  function liste() { return LISTE ? Promise.resolve(LISTE) : lire({}).then(function (r) { return (LISTE = r.gammes); }); }
  function gamme(id) { return GAMMES[id] ? Promise.resolve(GAMMES[id]) : lire({ gamme: id }).then(function (r) { return (GAMMES[id] = r.gamme); }); }
  /* Le guide de GM colle parfois « qui » au mot d'avant */
  function propre(t) { return String(t || '').replace(/\s*qui$/, '').replace(/([^\s])qui comprend/g, '$1 qui comprend').replace(/([a-zé\])])comprend(?= (le|la|les|des|un|une|du) )/g, '$1 comprend'); }
  function court(t) { t = propre(t).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').replace(/, cabine (double|multiplace|classique)(?= *($|,))/i, '').trim(); return t.length > 110 ? t.slice(0, 107).replace(/\s\S*$/, '') + '…' : t; }
  function sansTitre(t) { var r = t.replace(/^(Moteurs?|Roues?|Pneus?|Sièges?)\s*,\s*(de )?/i, ''); return r ? r.charAt(0).toUpperCase() + r.slice(1) : t; }
  function nomVersion(g, v) { var n = v.n.replace(/\s*\(S\/O\)/, ''), nb = g.versions.filter(function (x) { return x.n === v.n; }).length; return n.charAt(0).toUpperCase() + n.slice(1) + (nb > 1 ? ' (' + v.code + ' ' + v.peg + ')' : ''); }

  P0.batirAncien = P0.batir;
  P0.batir = function (deja) {
    if (deja && !(deja.gm && deja.gm.neuf)) { this.batirAncien(deja); return; }
    var self = this, G0 = deja ? deja.gm : null, g = null, V = null, M = null, choix = [], mains = {}, parc = false, attente = null, info = '', cherche = '', lecture = 0, X = null, tout = {};
    var sMa = h('select.saisie', { id: 'bn-ma' }), sMo = h('select.saisie', { id: 'bn-mo' }), sVe = h('select.saisie', { id: 'bn-ve' });
    var champ = function (el, lib) { return h('div.champ', [h('label', { 'for': el.id, text: lib }), el]); };
    var emplir = function (s, l, val) { A.vider(s); l.forEach(function (x) { s.appendChild(h('option', { value: String(x[0]), text: x[1] })); }); if (val !== undefined) s.value = String(val); };
    var zS = h('p.dk-aide', { role: 'status' }), zR = h('div'), zP = h('div.bt-g.bn-deux'), zC = h('div.bt-config'), zA = h('div.bt-avis', { role: 'status', 'aria-live': 'polite' }), zT = h('div.bt-pied'), err = h('p.dk-etat.non', { role: 'alert' }), im = h('img.bt-image', { alt: 'Le véhicule avec la couleur et les options choisies', hidden: true, onerror: function () { im.hidden = true; } });
    var fen = null, main = h('button.btn', { type: 'button', text: 'Autre modèle : remplir à la main', onclick: function () { if (fen) fen.fermer(); self.batirMain(); } });
    var corps = h('div.bt', [h('div.bt-g', [champ(sMa, 'Marque'), champ(sMo, 'Modèle 2027')]), champ(sVe, 'Version'), deja ? null : h('div', [main]), zS, zR, zC, h('div.bt-bas', [zA, zP, h('div.bt-fin', [im, zT]), err])]);

    var nom = function (c) { return court(M.nom(c)); };
    var prix = function (c) { if (mains[c] !== undefined && mains[c] !== '') return nombre(mains[c]); return M.base.indexOf(c) >= 0 ? 0 : M.prixDe(c, X.S).v; };
    /* Ce qui est déjà de série n'a pas à être un choix */
    var nettoyer = function (l) { return l.filter(function (c) { return M.base.indexOf(c) < 0 || !M.complet(l.filter(function (y) { return y !== c; })).S.has(c); }); };
    var compte = function (l) { var q = M.chiffrer(l), t = q.total, manque = []; q.inconnus.forEach(function (c) { if (mains[c] !== undefined && String(mains[c]).trim() !== '') t += nombre(mains[c]); else manque.push(c); }); return { pdsf: t + 100, manque: manque, q: q }; };
    var poser = function (l) { choix = nettoyer(l); attente = null; dessiner(); };
    var noms = function (l, signe) { return l.map(function (c) { var p = prix(c); return nom(c) + (p ? ' (' + (signe ? signe + ' ' : '') + arg(p) + ')' : ''); }).join(', '); };
    var suite = function (r, c) {
      info = ''; if (r.impossible) { var ex = r.codes ? r.codes.filter(function (y) { return y !== c; }).map(nom).join(', ') : ''; info = nom(c) + ' : ' + (ex ? 'ne va pas avec ' + ex + '.' : r.impossible.charAt(0).toLowerCase() + r.impossible.slice(1)); attente = null; dessiner(); return; }
      if (r.demander) { attente = { c: c, demander: r.demander, pour: r.pour, extra: r.extra || [] }; dessiner(); return; }
      var plus = r.ajoute.filter(function (y) { return y !== c; }), moins = r.enleve.filter(function (y) { return y !== c && !(M.cat(y) && M.cat(y) === M.cat(c)); });
      if (moins.length || plus.some(function (y) { var p = M.chiffrer(r.choix).lignes.filter(function (z) { return z.code === y; })[0]; return p && p.prix !== 0; })) { attente = { c: c, choix: r.choix, plus: plus, moins: moins }; dessiner(); return; }
      poser(r.choix);
    };
    var prendre = function (c, extra) { err.textContent = ''; suite(M.ajouter(choix, c, extra), c); };
    var lacher = function (c) { err.textContent = ''; suite(M.enlever(choix, c), c); };

    var selection = function (cat, titre) {
      var l = Array.from(M.livrables).filter(function (c) { return M.cat(c) === cat && (cat === 'couleur' || cat === 'interieur' || M.base.indexOf(c) >= 0 || (g.opts[c].p || g.opts[c].o)) && (parc || !M.parc(c)) && !((!g.guide || V.sr) && M.horsVersion(c)); }), a = l.filter(function (c) { return X.S.has(c); })[0];
      if (cat === 'interieur' && !l.length) return null; if (l.length < 2 && cat !== 'couleur') return null;
      l.sort(function (x, y) { return nom(x).localeCompare(nom(y), 'fr'); });
      var s = h('select.saisie', { id: 'bn-' + cat }, (a ? [] : [h('option', { value: '', text: (!g.guide || V.sr) && !/couleur|interieur/.test(cat) ? 'De série' : 'À choisir' })]).concat(l.map(function (c) { var p = X.dans[c] || M.base.indexOf(c) >= 0 ? 0 : prix(c); return h('option', { value: c, text: sansTitre(nom(c)) + (p ? ', ' + arg(p) : p === null ? ', prix à confirmer' : '') }); }))); s.value = a || '';
      s.addEventListener('change', function () { var c = s.value; s.value = a || ''; if (c) prendre(c); });
      return h('div.champ', [h('label', { 'for': s.id, text: titre }), s]);
    };
    var saisiePrix = function (c) { var i = h('input.saisie', { type: 'text', inputmode: 'decimal', value: mains[c] || '', placeholder: 'PDSF lu dans Global Connect', 'aria-label': 'PDSF de ' + nom(c) }); i.addEventListener('input', function () { mains[c] = i.value; pied(); }); return i; };
    var ligne = function (c) {
      var pris = X.S.has(c), inclus = pris && (X.dans[c] || choix.indexOf(c) < 0), p = prix(c), x = g.opts[c] || {}, plein = court(x.n).toLowerCase() !== nom(c).toLowerCase() ? propre(x.n) : '';
      var k = h('input', { type: 'checkbox', id: 'bn-o-' + c }); k.checked = pris; k.disabled = !!inclus && choix.indexOf(c) < 0;
      k.addEventListener('change', function () { k.checked = pris; if (pris) lacher(c); else prendre(c); });
      return h('div.bt-gm', [k, h('label', { 'for': 'bn-o-' + c }, [h('span', { text: nom(c) }), h('small', { text: c + (plein ? ' · ' + plein : '') })]), h('b', { text: inclus ? 'Compris' : p === null ? 'À confirmer' : p ? arg(p) : 'Sans frais' })]);
    };
    var filtrer = function () { var q = norm(cherche).split(' ').filter(Boolean); [].forEach.call(zC.querySelectorAll('.bt-gm'), function (l) { var t = norm(l.textContent); l.hidden = !q.every(function (m) { return t.indexOf(m) >= 0; }); }); [].forEach.call(zC.querySelectorAll('details.bn-cat'), function (d) { var n = d.querySelectorAll('.bt-gm:not([hidden])').length; d.hidden = !n; if (q.length) d.open = !!n; else d.open = !!tout[d.getAttribute('data-g')]; }); };
    var dessiner = function () {
      var act = document.activeElement && corps.contains(document.activeElement) ? document.activeElement.id : '', haut = [], el = corps.parentNode; while (el && el !== document.body) { haut.push([el, el.scrollTop]); el = el.parentNode; }
      A.vider(zC); A.vider(zR); A.vider(zP); zS.textContent = info; if (!M) return; X = M.complet(choix);
      if (!g.guide || V.sr) zR.appendChild(h('p.dk-etat.att', { text: 'GM n\'a pas encore publié les règles d\'options de cette version. Les prix sont officiels, mais vérifiez dans Global Connect que les options choisies vont ensemble.' }));
      zC.appendChild(h('div.bt-g.bn-deux', CHOIX.map(function (q) { return selection(q[0], q[1]); }).filter(Boolean)));
      var L = {}; Array.from(M.livrables).forEach(function (c) {
        var x = g.opts[c], cat = M.cat(c); if (!x || CHOIX.some(function (q) { return q[0] === cat; }) || M.base.indexOf(c) >= 0 || /^pn|^pont/.test(cat) && !x.p) return; if ((!g.guide || V.sr) && M.horsVersion(c)) return; if (!x.p && !x.o) return; if (!x.p && X.dans[c] === undefined && !X.S.has(c) && (x.r || {})[V.peg] && M.compris(c)) return;
        var f = x.f || '', pc = /parc/i.test(f) || /^ÉFS/.test(f) || /^(Démarrage API|API |Télématique OnStar|Couleur extérieure spéciale)/.test(x.n || '') || M.parc(c); if (pc && !parc && !X.S.has(c)) return;
        var k = pc ? 'parc' : x.opl ? 'opl' : GROUPES.some(function (q) { return q[0] === f; }) ? f : ''; (L[k] = L[k] || []).push(c);
      });
      var nb = Object.keys(L).reduce(function (t, k) { return t + L[k].length; }, 0);
      if (nb > 8) { var q = h('input.saisie', { type: 'search', id: 'bn-cherche', placeholder: 'Chercher une option', 'aria-label': 'Chercher une option', value: cherche }); q.addEventListener('input', function () { cherche = q.value; filtrer(); }); zC.appendChild(q); }
      GROUPES.forEach(function (gr) {
        var l = L[gr[0]]; if (!l) return; l.sort(function (a, b) { return nom(a).localeCompare(nom(b), 'fr'); }); var n = l.filter(function (c) { return X.S.has(c); }).length;
        var d = h('details.bn-cat', { 'data-g': gr[0] || 'x' }, [h('summary', [h('span', { text: gr[1] }), h('small', { text: n ? n + (n > 1 ? ' choisies' : ' choisie') : l.length + (l.length > 1 ? ' offertes' : ' offerte') })])].concat(l.map(ligne))); d.open = !!tout[gr[0] || 'x']; d.addEventListener('toggle', function () { if (!cherche) tout[gr[0] || 'x'] = d.open; }); zC.appendChild(d);
      });
      var kp = h('input', { type: 'checkbox', id: 'bn-parc' }); kp.checked = parc; kp.addEventListener('change', function () { parc = kp.checked; refaire(choix); }); zC.appendChild(h('label.bn-parc', { 'for': 'bn-parc' }, [kp, h('span', 'Commande de parc (entreprise)')]));
      M.chiffrer(choix).inconnus.forEach(function (c, i) { var e = saisiePrix(c); e.id = 'bn-px' + i; zP.appendChild(h('div.champ', [h('label', { 'for': e.id, text: 'Prix à inscrire : ' + nom(c) }), e])); });
      if (cherche) filtrer(); avis(); pied(); haut.forEach(function (x) { x[0].scrollTop = x[1]; });
      if (attente) { var b = zA.querySelector('button'); if (b) b.focus({ preventScroll: true }); } else if (act) { var e = document.getElementById(act); if (e) e.focus({ preventScroll: true }); }
    };
    var avis = function () {
      A.vider(zA); zC.inert = !!attente; if (!attente) return; var a = attente, garder = h('button.btn', { type: 'button', text: 'Garder comme avant', onclick: function () { attente = null; dessiner(); } });
      if (a.demander) {
        zA.appendChild(h('p', [h('strong', { text: 'Avec « ' + nom(a.pour || a.c) + ' », choisissez :' })]));
        var boutons = a.demander.slice(0, 12).map(function (l) { return h('button.btn', { type: 'button', text: l.map(function (c) { var p = X.S.has(c) ? 0 : prix(c); return nom(c) + (p ? ', ' + arg(p) : ''); }).join(' + '), onclick: function () { attente = null; prendre(a.c, a.extra.concat(l)); } }); });
        zA.appendChild(h('div.bt-choix', boutons.concat([garder]))); return;
      }
      if (a.moins.length) zA.appendChild(h('p', [h('strong', 'Ne va pas avec ce choix, sera enlevé : '), a.moins.map(nom).join(', ') + '.']));
      if (a.plus.length) zA.appendChild(h('p', [h('strong', 'Obligatoire avec ce choix, sera ajouté : '), noms(a.plus) + '.']));
      zA.appendChild(h('p', 'Le PDSF passe de ' + arg(compte(choix).pdsf) + ' à ' + arg(compte(a.choix).pdsf) + '.'));
      zA.appendChild(h('div.bt-choix', [h('button.btn.primaire', { type: 'button', text: 'Accepter', onclick: function () { poser(a.choix); } }), garder]));
    };
    var de = function (cat) { return Array.from(X.S).filter(function (c) { return M.cat(c) === cat; })[0]; };
    var image = function () {
      var co = de('couleur'); if (!co) return ''; var l = [co, de('moteur'), de('roueopl') || de('roue'), co, de('siegeav'), de('interieur')].concat(choix.filter(function (c) { return !/^(couleur|moteur|roue|roueopl|siegeav|interieur)$/.test(M.cat(c)); })).filter(Boolean);
      return 'https://cgi.' + CGI[g.marque] + '.com/mmgprod-us/dynres/prove/image.gen?i=' + g.annee + '/' + V.code + '/' + V.code + '__' + V.peg + '/' + l.slice(0, 30).join('_') + 'gmds2.jpg&v=deg01&std=true&country=US&BYO=true&background=F6F6F6';
    };
    var pied = function () {
      A.vider(zT); if (!M) { im.hidden = true; return; } var u = image(); if (im.getAttribute('data-u') !== u) { im.setAttribute('data-u', u); im.hidden = !u; if (u) im.src = u; }
      var c = compte(choix); zT.appendChild(h('p.dk-aide', { text: 'PDSF ' + arg(c.pdsf) + ' + transport ' + arg(V.tr) })); zT.appendChild(h('p.bt-total', { text: 'Prix avec transport : ' + arg(c.pdsf + V.tr) }));
      if (c.manque.length) zT.appendChild(h('p.dk-etat.non', { text: c.manque.length > 1 ? 'GM ne publie pas le prix de ' + c.manque.length + ' choix : inscrivez-les ci-dessus.' : 'GM ne publie pas ce prix : inscrivez-le ci-dessus.' }));
    };
    var refaire = function (veut, telquel) {
      M = new N.Moteur(g, V, { parc: parc }); attente = null; var perdus = [], l = [];
      /* une unité gardée se rouvre telle quelle ; les choix ne sont rejoués que si la version ou le genre de commande change */
      if (telquel && veut.every(function (c) { return M.livrables.has(c); })) { choix = veut.slice(); info = ''; dessiner(); return; }
      (veut || []).forEach(function (c) { var r = M.ajouter(l, c, l.length ? undefined : []); if (r.choix) l = r.choix; else if (r.demander) { var t = r.demander.filter(function (z) { return z.every(function (y) { return veut.indexOf(y) >= 0; }); })[0]; r = t ? M.ajouter(l, c, (r.extra || []).concat(t)) : r; if (r.choix) l = r.choix; } });
      choix = nettoyer(l); X = M.complet(choix); perdus = (veut || []).filter(function (c) { return !X.S.has(c); }); info = perdus.length ? 'Pas repris sur cette version : ' + perdus.map(function (c) { return court(M.nom(c)); }).join(', ') + '.' : ''; dessiner();
    };
    var version = function (veut, telquel) { var i = sVe.value; err.textContent = ''; if (i === '') { M = V = null; dessiner(); pied(); return; } V = g.versions[Number(i)]; refaire(veut || choix, telquel); };
    var prendreGamme = function (G) {
      var n = ++lecture, id = sMo.value; g = V = M = null; choix = []; mains = {}; cherche = ''; info = 'Chargement…'; A.vider(sVe); dessiner(); pied();
      gamme(id).then(function (r) {
        if (n !== lecture || !corps.isConnected) return; g = r; info = ''; var L = g.versions.map(function (v, i) { return [i, nomVersion(g, v) + ', ' + arg(v.pdsf)]; });
        emplir(sVe, [['', 'Choisir la version']].concat(L), ''); var ix = -1;
        if (G) { ix = g.versions.findIndex(function (v) { return v.code === G.code && v.peg === G.peg && v.n === G.version; }); if (ix < 0) info = 'Cette version n\'est plus dans les prix de GM : choisissez-en une autre.'; } else if (L.length === 1) ix = 0;
        if (ix >= 0) { sVe.value = String(ix); mains = Object.assign({}, (G && G.prix) || {}); parc = !!(G && G.parc); version(G ? G.choix : [], !!G); } else { zS.textContent = info; }
      }, function (e) { if (n !== lecture || !corps.isConnected) return; info = ''; zS.textContent = ''; err.textContent = (e && e.message) || 'Les prix GM ne répondent pas.'; });
    };
    var modeles = function (veut) { var l = LISTE.filter(function (x) { return x.marque === sMa.value; }); emplir(sMo, l.map(function (x) { return [x.id, x.nom]; }), veut || l[0].id); };
    zS.textContent = 'Chargement…';
    liste().then(function (l) {
      if (!corps.isConnected) return; var ma = l.map(function (x) { return x.marque; }).filter(function (x, i, t) { return t.indexOf(x) === i; }), g0 = G0 && l.filter(function (x) { return x.id === G0.gamme; })[0];
      emplir(sMa, ma.map(function (k) { return [k, k === 'GMC' ? k : k.charAt(0) + k.slice(1).toLowerCase()]; }), g0 ? g0.marque : ma[0]); modeles(g0 && g0.id); prendreGamme(G0);
    }, function (e) { zS.textContent = ''; err.textContent = ((e && e.message) || 'Les prix GM ne répondent pas.') + ' Vous pouvez remplir à la main.'; });
    sMa.addEventListener('change', function () { modeles(); prendreGamme(); }); sMo.addEventListener('change', function () { prendreGamme(); }); sVe.addEventListener('change', function () { version(); });

    fen = A.modale({ titre: deja ? 'Modifier l\'unité' : 'Bâtir une unité neuve', large: true, corps: corps, boutons: [{ texte: 'Annuler', action: function (f) { f(); } }, { texte: deja ? 'Enregistrer' : 'Continuer', classe: 'primaire', action: function (f) {
      var refus = function (t) { err.textContent = t; return false; }; if (!M) return refus('Choisissez la version.'); if (attente) return refus('Répondez d\'abord à la question en vert.');
      var c = compte(choix); if (c.manque.length) return refus('Inscrivez le PDSF de : ' + c.manque.map(nom).join(', ') + '.');
      var v = N.unite(g, V, M, choix, c, { mains: mains, parc: parc, image: image(), compagnie: self.cie, vin: reference() });
      f(); if (!I.traits(v).modele) A.toast('Pas de programme GM reconnu pour ce modèle : vérifiez les rabais et les taux.', 'attention', 7000); self.edVieux = null; self.prendre(v.vin, false, v); return false;
    } }] });
  };
  /* La fiche que le Desking garde. */
  N.unite = function (g, V, M, choix, c, x) {
    var X = c.q, nomDe = function (k) { return court(M.nom(k)); }, de = function (cat) { return Array.from(X.S).filter(function (y) { return M.cat(y) === cat; })[0]; }, t = norm(V.n), hd = /(2500|3500) HD/.test(g.nom), mo = de('moteur'), nm = mo ? nomDe(mo).replace(/^(Propulsion|Moteur)\s*,?\s*(Moteur\s*)?/i, '').replace(/,?\s*\([^)]*(\)|$).*$/, '') : '', d = new Date();
    var cab = /SILVERADO|SIERRA/.test(norm(g.nom)) && !/\bEV\b/.test(norm(g.nom)) ? (/CLASSIQUE/.test(t) ? 'REGULAR' : /DOUBLE/.test(t) ? 'DOUBLE' : /MULTIPLACE/.test(t) ? 'CREW' : '') : '';
    nm = /^aucun/i.test(nm) ? '' : nm.replace(/(\d) ?L(?=à|avec)/g, '$1 L ').split(/ à injection| avec gestion|;/)[0];
    if (hd && mo) { var li = /(\d,\d) ?L/.exec(M.nom(mo)); nm = (/duramax|diesel/i.test(M.nom(mo)) ? 'Duramax diesel' : 'V8 essence') + (li ? ' ' + li[1] + ' L' : ''); }
    var ve = hd ? V.n.split(',').pop().trim() : V.n.replace(/ à cabine .*$/, '').replace(new RegExp('^(camion |vus )?' + g.nom.replace(/[^\w ]/g, '.') + '\\s*', 'i'), ''), rm = /\b[42]RM\b/.exec(V.n); if (rm && ve.indexOf(rm[0]) < 0) ve += ' ' + rm[0];
    var options = X.lignes.map(function (l) { var p = l.prix === null ? nombre(x.mains[l.code]) : l.prix; return { nom: nomDe(l.code), prix: p, code: l.code }; }).filter(function (o) { return o.prix || !/^(couleur|interieur|moteur)$/.test(M.cat(o.code)); }); options.push({ nom: 'Frais de climatisation', prix: 100, code: '' });
    return { vin: x.vin, bati: true, gm: { neuf: 1, gamme: g.id, code: V.code, peg: V.peg, version: V.n, choix: choix.slice(), prix: x.mains, parc: x.parc, image: x.image }, base: V.pdsf, compagnie: x.compagnie, annee: g.annee, marque: g.marque, modele: g.nom + (cab ? ' ' + cab : ''), version: ve || V.n, modelNum: V.code, moteur: nm, couleur: de('couleur') ? nomDe(de('couleur')) : '', stock: '', statut: 'À COMMANDER',
      options: options, prixDu: g.du, prix: c.pdsf + V.tr, pdsfTotal: c.pdsf, extra: { pdsf: c.pdsf, transport: V.tr, options: Array.from(X.S).filter(function (k) { return choix.indexOf(k) >= 0 || X.dans[k] || /^(moteur|couleur|interieur|roue)$/.test(M.cat(k)); }).concat([V.peg]).join(' ') }, pdsfF: c.pdsf, transportF: V.tr, pdsfBaseF: V.pdsf, approxF: false };
  };
  if (!document.getElementById('css-desking-neuf')) { var s = document.createElement('style'); s.id = 'css-desking-neuf'; s.textContent = '.bn-cat{border:1px solid var(--ligne);border-radius:10px;padding:0 14px}.bn-cat[hidden]{display:none}.bn-cat summary{display:flex;justify-content:space-between;align-items:center;gap:12px;min-height:48px;cursor:pointer;font-size:16px;font-weight:600}.bn-cat summary::before{content:"+";font-size:20px;width:16px}.bn-cat[open] summary::before{content:"−"}.bn-cat summary span{flex:1}.bn-cat summary small{font-size:14px;font-weight:400;color:var(--encre-3)}.bn-parc{display:flex;align-items:center;gap:10px;min-height:44px;font-size:15px}.bn-parc input{width:22px;height:22px}.bt-config[inert]{opacity:.55}.bn-deux{grid-template-columns:repeat(2,minmax(0,1fr))!important}@media(max-width:600px){.bn-deux{grid-template-columns:minmax(0,1fr)!important}}.bn-deux select{text-overflow:ellipsis}'; document.head.appendChild(s); }
}(this));
