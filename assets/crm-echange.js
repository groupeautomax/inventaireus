/* =========================================================================
   crm-echange.js — les leads du site avec un échange : la direction confirme l'envoi du lien d'évaluation (15 déc. 2026)

   Suggestion S319075179F (Frederic Beauvais) ; Maxime : le message part seulement après la confirmation du directeur, essai
   avec Hawkesbury. Le serveur (CrmEchange.gs) repère les leads (copies ADF de D2C, Crm.gs) qui mentionnent un véhicule à
   échanger ; ici, Accueil › À faire › « Leads du site avec un échange » ouvre la liste : pour chaque client, « Envoyer par
   texto » (le texte de Fred, en français ou en anglais), « par courriel », ou « Ne pas envoyer ». Rien ne part sans ce clic.
   Routes : GET ?crmEchanges=1 · POST crmLienEval { id, canal, langue } ou { id, ignorer: true }.
   ========================================================================= */
(function () {
  'use strict';
  var AMX = window.AMX, h = AMX.h;
  var cache = { d: null, quand: 0, p: null };
  var ROLES = { proprietaire: 1, admin: 1, gestionnaire: 1, direction_ventes: 1, directeur_commercial: 1 };

  function peutVoir() {
    var s = AMX.session || {}, r = String(s.role || '');
    return !!(ROLES[r] || (AMX.perm && (AMX.perm('gererUtilisateurs') || AMX.perm('gererAdmins'))));
  }
  /* L'Accueil se redessine souvent : on ne relit qu'aux 2 minutes (une lecture servie de la mémoire ne relance pas l'Accueil). */
  function aRelire() { return peutVoir() && !cache.p && Date.now() - cache.quand > 120000; }
  function charger() {
    if (cache.p) return cache.p;
    cache.p = AMX.get({ crmEchanges: 1 }, { secours: false, lot: false, lectures: false, discret: true }).then(function (d) {
      cache.p = null; cache.quand = Date.now();
      cache.d = d && d.ok && Array.isArray(d.echanges) ? d : { echanges: [], actives: [] };
      return cache.d;
    }, function (e) { cache.p = null; cache.quand = Date.now(); throw e; });
    return cache.p;
  }
  function enCache() { return cache.d; }
  function nomCie(c) { return (AMX.COMPAGNIES_TOUTES && AMX.COMPAGNIES_TOUTES[c]) || c; }
  function tel(t) { t = String(t || ''); return t.length === 10 ? t.slice(0, 3) + ' ' + t.slice(3, 6) + '-' + t.slice(6) : t; }

  function ouvrir() {
    var corps = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } });
    var m = AMX.modale({ titre: 'Leads du site avec un échange', corps: corps, large: true, boutons: [{ texte: 'Fermer' }] });
    var dessiner = function () {
      AMX.vider(corps);
      var d = cache.d || { echanges: [] };
      corps.appendChild(h('p.doux.petit', { style: { margin: 0 }, text: 'Ces clients ont rempli un formulaire du site en mentionnant un véhicule à échanger. Le lien d\'évaluation part seulement quand vous cliquez « Envoyer ». Quand le client remplit le lien, une demande d\'évaluation se crée toute seule.' + (d.actives && d.actives.length ? ' (Essai : ' + d.actives.map(nomCie).join(', ') + '.)' : '') }));
      if (!d.echanges.length) { corps.appendChild(h('p', { text: 'Aucun lead avec un échange en attente.' })); return; }
      d.echanges.forEach(function (x) {
        var langue = h('select.saisie', { style: { maxWidth: '130px' }, 'aria-label': 'Langue du message' }, [h('option', { value: 'fr', text: 'Français' }), h('option', { value: 'en', text: 'English' })]);
        langue.value = /^en|anglais/i.test(x.langue || '') ? 'en' : 'fr';
        var zone = h('div.carte', { style: { padding: '10px 12px' } });
        var etat = h('div.mini');
        var agir = function (corpsPost, btn, question, detail) {
          AMX.confirmer(question, detail, { ok: 'Envoyer' }).then(function (oui) {
            if (!oui) return;
            btn.classList.add('occupe'); btn.disabled = true;
            AMX.post(Object.assign({ action: 'crmLienEval', id: x.id }, corpsPost), { secours: false, rejouer: false, delai: 60000 }).then(function (r) {
              if (!r || r.refuse || r.ok === false) throw new Error((r && r.erreur) || 'Refusé');
              AMX.toast(r.message || 'Fait.', 'ok', 9000);
              cache.d.echanges = cache.d.echanges.filter(function (y) { return y.id !== x.id; });
              dessiner();
              try { document.dispatchEvent(new CustomEvent('amx:crmEchange')); } catch (e) {}
            }).catch(function (e) { btn.classList.remove('occupe'); btn.disabled = false; etat.textContent = AMX.erreurTexte(e); etat.style.color = 'var(--rouge)'; });
          });
        };
        var bTexto = x.telephone && d.textos !== false ? h('button.btn.primaire.petit', { type: 'button', text: 'Envoyer par texto', onclick: function () {
          agir({ canal: 'texto', langue: langue.value }, bTexto, 'Envoyer le lien d\'évaluation par texto ?', 'À ' + (x.nom || 'le client') + ' au ' + tel(x.telephone) + ', en ' + (langue.value === 'en' ? 'anglais' : 'français') + ' : « Bonjour, merci pour votre demande ! Pour maximiser notre offre, ouvrez ce lien… complétez chaque champ et dites-nous tout, avec des photos. »');
        } }) : null;
        var bCourriel = x.courriel ? h('button.btn.petit', { type: 'button', text: 'Envoyer par courriel', onclick: function () {
          agir({ canal: 'courriel', langue: langue.value }, bCourriel, 'Envoyer le lien d\'évaluation par courriel ?', 'À ' + (x.nom || 'le client') + ' (' + x.courriel + '), en ' + (langue.value === 'en' ? 'anglais' : 'français') + '.');
        } }) : null;
        var bNon = h('button.btn.petit.fantome', { type: 'button', text: 'Ne pas envoyer', onclick: function () {
          AMX.confirmer('Ne pas envoyer de lien ?', (x.nom || 'Ce client') + ' disparaîtra de cette liste.', { ok: 'Ne pas envoyer' }).then(function (oui) {
            if (!oui) return;
            AMX.post({ action: 'crmLienEval', id: x.id, ignorer: true }, { secours: false }).then(function (r) {
              if (!r || r.refuse || r.ok === false) throw new Error((r && r.erreur) || 'Refusé');
              cache.d.echanges = cache.d.echanges.filter(function (y) { return y.id !== x.id; }); dessiner();
              try { document.dispatchEvent(new CustomEvent('amx:crmEchange')); } catch (e) {}
            }).catch(function (e) { AMX.toast(AMX.erreurTexte(e), 'erreur'); });
          });
        } });
        zone.appendChild(h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' } }, [
          h('b', { text: x.nom || '(sans nom)' }), h('span.mini.doux', { text: nomCie(x.compagnie) + ' · ' + (x.recuLe ? AMX.fmtDate(String(x.recuLe).replace(' ', 'T'), true) : '') })]));
        zone.appendChild(h('div', { style: { margin: '4px 0' } }, [h('span.badge.ambre.sans-point', { text: 'Échange' }), ' ', h('span', { text: x.echange || '' })]));
        zone.appendChild(h('div.mini.doux', { text: [x.vehicule ? 'Veut : ' + x.vehicule : '', x.telephone ? tel(x.telephone) : '', x.courriel || '', x.source || ''].filter(Boolean).join(' · ') }));
        zone.appendChild(h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center', marginTop: '8px' } }, [langue, bTexto, bCourriel, bNon]));
        zone.appendChild(etat);
        corps.appendChild(zone);
      });
    };
    if (cache.d) dessiner(); else corps.appendChild(h('p.doux', { text: 'Lecture…' }));
    charger().then(function () { if (corps.isConnected) dessiner(); }, function (e) { AMX.vider(corps); corps.appendChild(h('p', { text: AMX.erreurTexte(e) })); });
    return m;
  }

  AMX.crmEchange = { peutVoir: peutVoir, aRelire: aRelire, charger: charger, enCache: enCache, ouvrir: ouvrir };
})();
