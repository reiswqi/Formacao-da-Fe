// Formation pour affermir la foi — amélioration progressive. Tout fonctionne sans JavaScript
// pour la lecture ; ce script ajoute l’enregistrement automatique, la reprise et les outils.
(function () {
  'use strict';
  var csrf = document.body.dataset.csrf || '';
  var root = document.documentElement;

  function post(url, data) {
    var body = new URLSearchParams(data); body.set('csrf', csrf);
    return fetch(url, { method: 'POST', body: body, headers: { 'Accept': 'application/json', 'X-CSRF': csrf }, credentials: 'same-origin' })
      .then(function (r) { if (r.status === 409) return r.json().then(function (j) { var e = new Error('conflit'); e.data = j; throw e; }); if (!r.ok) throw new Error('http ' + r.status); return r.json(); });
  }

  // — État d’enregistrement
  function setState(el, state, text) {
    if (!el) return; el.dataset.etat = state; el.textContent = text;
  }
  var pending = [];
  function online() { return navigator.onLine !== false; }
  window.addEventListener('online', function () { flushPending(); });
  function flushPending() { var q = pending.slice(); pending = []; q.forEach(function (fn) { fn(); }); }

  // — Préférences (taille, thème)
  var sizes = ['16', '18', '20', '22'], themes = ['sombre', 'clair', 'papier'];
  function savePrefs(p) {
    try { var cur = JSON.parse(localStorage.getItem('prefs') || '{}'); Object.assign(cur, p); localStorage.setItem('prefs', JSON.stringify(cur)); } catch (e) {}
    post('/api/prefs', p).catch(function () {});
  }
  document.addEventListener('click', function (ev) {
    var t = ev.target.closest('[data-taille]');
    if (t && t.tagName === 'BUTTON') {
      var i = sizes.indexOf(root.dataset.taille || '18'); i = Math.max(0, Math.min(sizes.length - 1, i + (t.dataset.taille === '+' ? 1 : -1)));
      root.dataset.taille = sizes[i]; savePrefs({ taille: sizes[i] }); return;
    }
    if (ev.target.closest('[data-theme-suivant]')) {
      var j = (themes.indexOf(root.dataset.theme || 'sombre') + 1) % themes.length; root.dataset.theme = themes[j]; savePrefs({ theme: themes[j] }); return;
    }
    if (ev.target.closest('[data-imprimer]')) { document.querySelectorAll('details').forEach(function (d) { if (!d.classList.contains('reponse')) d.open = true; }); window.print(); return; }
  });

  // — Confirmation avant actions irréversibles
  document.addEventListener('submit', function (ev) {
    var f = ev.target; if (f.dataset.confirm && !window.confirm(f.dataset.confirm)) ev.preventDefault();
  }, true);

  // — Favoris sans rechargement
  document.querySelectorAll('form[data-ajax="favori"]').forEach(function (f) {
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var btn = f.querySelector('button'); var label = btn.querySelector('span');
      post('/api/favori', { item: f.item.value }).then(function (j) {
        btn.setAttribute('aria-pressed', String(j.favori)); if (label) label.textContent = j.favori ? 'Retirer des favoris' : 'Ajouter aux favoris';
      }).catch(function () { f.submit(); });
    });
  });

  // — Champs de lecture : réponses privées, cases, messages adaptés (enregistrement automatique)
  var texte = document.querySelector('.texte[data-champs]');
  if (texte) {
    var values = {}; try { values = JSON.parse(texte.dataset.champs || '{}'); } catch (e) {}
    texte.querySelectorAll('[data-field]').forEach(function (el) {
      var id = el.dataset.field; if (values[id] !== undefined) { if (el.type === 'checkbox') el.checked = values[id] === 'oui'; else el.value = values[id]; }
    });
  }
  var status = document.createElement('p'); status.className = 'etat-sauvegarde no-print'; status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  status.style.cssText = 'position:fixed;left:16px;bottom:calc(76px + env(safe-area-inset-bottom));background:var(--panneau);padding:6px 12px;border-radius:8px;border:1px solid var(--filet);z-index:60;margin:0';
  var statusTimer;
  function flash(state, text) { if (!status.isConnected) document.body.appendChild(status); setState(status, state, text); clearTimeout(statusTimer); if (state === 'ok') statusTimer = setTimeout(function () { status.remove(); }, 2500); }
  function saveField(el) {
    var val = el.type === 'checkbox' ? (el.checked ? 'oui' : '') : el.value;
    if (el.dataset.default !== undefined && val === el.dataset.default) val = '';
    flash('cours', 'Enregistrement en cours…');
    var run = function () { post('/api/champ', { champ: el.dataset.field, valeur: val }).then(function () { flash('ok', 'Enregistré'); }).catch(function () { flash('erreur', online() ? 'Échec de l’enregistrement — réessai automatique' : 'Hors connexion — enregistrement dès le retour du réseau'); pending.push(run); }); };
    run();
  }
  var timers = new WeakMap();
  document.addEventListener('input', function (ev) {
    var el = ev.target.closest('[data-field]'); if (!el) return;
    clearTimeout(timers.get(el)); timers.set(el, setTimeout(function () { saveField(el); }, el.type === 'checkbox' ? 0 : 900));
  });

  // — Copier un message (copie uniquement le texte modifié du champ)
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-copier]'); if (!b) return;
    var box = b.closest('.copier'); var ta = box.querySelector('textarea'); var st = box.querySelector('.etat-copie');
    var done = function () { st.textContent = 'Message copié. Vérifiez-le avant de l’envoyer vous-même.'; };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(ta.value).then(done, function () { ta.select(); document.execCommand('copy'); done(); });
    else { ta.select(); document.execCommand('copy'); done(); }
  });
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-reinitialiser]'); if (!b) return;
    var ta = b.closest('.copier').querySelector('textarea'); ta.value = ta.dataset.default; saveField(ta);
  });

  // — Position de lecture
  var art = document.querySelector('article[data-item]');
  if (art && 'IntersectionObserver' in window) {
    var itemId = art.dataset.item; var last = null; var sendTimer;
    var anchorInput = document.querySelector('[data-ancre-courante]');
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting && e.boundingClientRect.top < window.innerHeight * 0.5) last = e.target.id; });
      if (last) { if (anchorInput) anchorInput.value = last; clearTimeout(sendTimer); sendTimer = setTimeout(function () { post('/api/position', { item: itemId, ancre: last }).catch(function () {}); }, 1500); }
    }, { rootMargin: '0px 0px -50% 0px' });
    art.querySelectorAll('.texte [id^="p"]').forEach(function (el) { if (/^p\d+$/.test(el.id)) io.observe(el); });
  }
  var rep = document.querySelector('[data-reprendre]');
  if (rep && !location.hash) {
    rep.addEventListener('click', function (ev) { var el = document.getElementById(rep.dataset.reprendre); if (el) { ev.preventDefault(); el.scrollIntoView({ block: 'start' }); el.setAttribute('tabindex', '-1'); el.focus({ preventScroll: true }); } });
  }

  // — Recherche dans la page
  var findBtn = document.querySelector('[data-chercher]');
  if (findBtn) {
    var box = document.getElementById('recherche-page'); var input = box.querySelector('input'); var etat = box.querySelector('[data-recherche-etat]');
    findBtn.addEventListener('click', function () { box.hidden = !box.hidden; if (!box.hidden) input.focus(); });
    var norm = function (s) { return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); };
    input.addEventListener('input', function () {
      document.querySelectorAll('.texte mark[data-trouve]').forEach(function (m) { m.replaceWith(document.createTextNode(m.textContent)); });
      document.querySelector('.texte').normalize();
      var q = norm(input.value.trim()); if (q.length < 2) { etat.textContent = ''; return; }
      var walker = document.createTreeWalker(document.querySelector('.texte'), NodeFilter.SHOW_TEXT); var nodes = []; var n;
      while ((n = walker.nextNode())) { if (!n.parentElement.closest('textarea,script')) nodes.push(n); }
      var count = 0, first = null;
      nodes.forEach(function (node) {
        var t = norm(node.data); var i = t.indexOf(q); if (i < 0) return;
        var range = document.createRange(); range.setStart(node, i); range.setEnd(node, i + q.length);
        var m = document.createElement('mark'); m.dataset.trouve = '1'; range.surroundContents(m); count++; if (!first) first = m;
      });
      etat.textContent = count ? count + ' occurrence' + (count > 1 ? 's' : '') + ' (première affichée)' : 'Aucune occurrence';
      if (first) { var d = first.closest('details'); if (d) d.open = true; first.scrollIntoView({ block: 'center' }); }
    });
  }

  // — Filtres de sections (ex. 60 versets)
  document.querySelectorAll('[data-filtres]').forEach(function (bar) {
    var etat = bar.parentElement.querySelector('[data-filtres-etat]');
    bar.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-filtre]'); if (!b) return;
      bar.querySelectorAll('[data-filtre]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      var k = b.dataset.filtre; var shown = 0;
      document.querySelectorAll('.texte section.bloc[data-tags]').forEach(function (s) { var tags = s.dataset.tags.split(' '); var keep = !k || tags.indexOf(k) >= 0 || tags.indexOf('toujours') >= 0; s.hidden = !keep; if (keep && tags.indexOf('toujours') < 0) shown++; });
      if (etat) etat.textContent = shown + ' élément' + (shown > 1 ? 's' : '') + ' affiché' + (shown > 1 ? 's' : '');
    });
  });

  // — Fiches : enregistrement automatique, conflits, hors connexion
  document.querySelectorAll('form[data-copie]').forEach(function (form) {
    var st = form.querySelector('[data-etat-sauvegarde]'); var retry = form.querySelector('[data-reessayer]'); var t;
    function collect() {
      var d = { csrf: csrf, version: form.dataset.version, label: form.label ? form.label.value : '' };
      form.querySelectorAll('[name^="f."]').forEach(function (el) { d[el.name] = el.type === 'checkbox' ? (el.checked ? 'oui' : '') : el.value; });
      return d;
    }
    function save() {
      setState(st, 'cours', 'Enregistrement en cours…'); retry.hidden = true;
      var body = new URLSearchParams(collect());
      fetch(form.action, { method: 'POST', body: body, headers: { 'Accept': 'application/json' }, credentials: 'same-origin' }).then(function (r) {
        if (r.status === 409) return r.json().then(function (j) {
          setState(st, 'erreur', 'Cette copie a été modifiée sur un autre appareil.');
          if (window.confirm('Cette copie a été modifiée sur un autre appareil. OK : garder VOTRE version (elle remplacera l’autre). Annuler : charger la version de l’autre appareil.')) { form.dataset.version = j.version; save(); }
          else { Object.keys(j.distant).forEach(function (k) { var el = form.querySelector('[name="f.' + CSS.escape(k) + '"]'); if (el) { if (el.type === 'checkbox') el.checked = j.distant[k] === 'oui'; else el.value = j.distant[k]; } }); form.dataset.version = j.version; setState(st, 'ok', 'Version de l’autre appareil chargée.'); }
        });
        if (!r.ok) throw new Error('http');
        return r.json().then(function (j) { form.dataset.version = j.version; setState(st, 'ok', j.texte || 'Enregistré'); });
      }).catch(function () { setState(st, 'erreur', online() ? 'Échec de l’enregistrement.' : 'Hors connexion. Vos saisies restent sur cette page.'); retry.hidden = false; pending.push(save); });
    }
    form.addEventListener('input', function () { clearTimeout(t); setState(st, 'cours', 'Modifications non enregistrées…'); t = setTimeout(save, 1200); });
    form.addEventListener('submit', function (ev) { ev.preventDefault(); clearTimeout(t); save(); });
    retry.addEventListener('click', save);
    window.addEventListener('beforeunload', function (ev) { if (st.dataset.etat === 'cours' || st.dataset.etat === 'erreur') { ev.preventDefault(); ev.returnValue = ''; } });
  });

  // — Suivi : cases des 90 jours
  document.addEventListener('change', function (ev) {
    var c = ev.target.closest('[data-tache]'); if (!c) return;
    var st = document.querySelector('[data-etat-sauvegarde]');
    setState(st, 'cours', 'Enregistrement en cours…');
    post('/api/tache', { plan: c.dataset.plan, tache: c.dataset.tache, fait: c.checked ? 'oui' : 'non' }).then(function () { setState(st, 'ok', 'Enregistré'); })
      .catch(function () { setState(st, 'erreur', online() ? 'Échec — réessayez' : 'Hors connexion'); c.checked = !c.checked; });
  });

  // — Chronomètre de l’École
  document.querySelectorAll('.chrono').forEach(function (c) {
    var total = Number(c.dataset.minutes) * 60, left = total, iv = null; var out = c.querySelector('.chrono-temps');
    function show() { out.textContent = String(Math.floor(left / 60)).padStart(2, '0') + ':' + String(left % 60).padStart(2, '0'); }
    c.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-chrono]'); if (!b) return;
      if (b.dataset.chrono === 'start' && !iv) iv = setInterval(function () { left = Math.max(0, left - 1); show(); if (!left) { clearInterval(iv); iv = null; out.textContent += ' — temps écoulé'; } }, 1000);
      if (b.dataset.chrono === 'pause') { clearInterval(iv); iv = null; }
      if (b.dataset.chrono === 'reset') { clearInterval(iv); iv = null; left = total; show(); }
    });
  });

  // — Mode présentation (École) : titres et questions, sans données personnelles
  var pres = document.querySelector('[data-presentation]');
  if (pres) pres.addEventListener('click', function () {
    var slides = []; document.querySelectorAll('.texte section.bloc').forEach(function (s) {
      var h = s.querySelector('h2'); var qs = Array.prototype.map.call(s.querySelectorAll('.question > p:not(.encadre-titre), .participant p, .participant li'), function (p) { return p.textContent; });
      slides.push({ t: h ? h.textContent : '', q: qs.slice(0, 4) });
    });
    var k = 0; var ov = document.createElement('div'); ov.className = 'presentation'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.tabIndex = -1;
    function draw() { ov.innerHTML = ''; var h = document.createElement('h2'); h.textContent = slides[k].t; h.style.fontSize = '1.6em'; ov.appendChild(h); slides[k].q.forEach(function (q) { var p = document.createElement('p'); p.textContent = q; ov.appendChild(p); }); var n = document.createElement('p'); n.style.cssText = 'font-size:.4em;opacity:.7;margin-top:auto'; n.textContent = (k + 1) + ' / ' + slides.length + ' · flèches pour naviguer · Échap pour quitter'; ov.appendChild(n); }
    ov.addEventListener('keydown', function (e) { if (e.key === 'Escape') { ov.remove(); pres.focus(); } if (e.key === 'ArrowRight' || e.key === ' ') { k = Math.min(slides.length - 1, k + 1); draw(); } if (e.key === 'ArrowLeft') { k = Math.max(0, k - 1); draw(); } });
    ov.addEventListener('click', function () { k = (k + 1) % slides.length; draw(); });
    draw(); document.body.appendChild(ov); ov.focus();
  });

  // — Faire le point (OB06) : stockage local et temporaire, jamais envoyé
  document.querySelectorAll('[data-faire-le-point]').forEach(function (box) {
    var key = 'faire-le-point'; var res = box.querySelector('[data-point-resultat]');
    var saved = {}; try { saved = JSON.parse(sessionStorage.getItem(key) || '{}'); } catch (e) {}
    function upd() { var n = box.querySelectorAll('[data-local]:checked').length; res.textContent = n ? n + ' signe' + (n > 1 ? 's' : '') + ' coché' + (n > 1 ? 's' : '') + '. Choisissez un seul ajustement pour cette semaine dans le plan de huit semaines.' : ''; }
    box.querySelectorAll('[data-local]').forEach(function (c) { c.checked = !!saved[c.dataset.local]; c.addEventListener('change', function () { saved[c.dataset.local] = c.checked; try { sessionStorage.setItem(key, JSON.stringify(saved)); } catch (e) {} upd(); }); });
    box.querySelector('[data-point-effacer]').addEventListener('click', function () { saved = {}; try { sessionStorage.removeItem(key); } catch (e) {} box.querySelectorAll('[data-local]').forEach(function (c) { c.checked = false; }); upd(); });
    upd();
  });

  // — Plan personnel (OB08) : imprimer seulement les éléments cochés
  document.querySelectorAll('[data-imprimer-plan]').forEach(function (b) {
    b.addEventListener('click', function () {
      var form = b.closest('form'); var hidden = [];
      form.querySelectorAll('fieldset').forEach(function (fs) { var inc = fs.querySelector('[data-inclure]'); if (inc && !inc.checked) { fs.classList.add('no-print'); hidden.push(fs); } });
      window.print(); hidden.forEach(function (fs) { fs.classList.remove('no-print'); });
    });
  });

  // — Impression directe depuis la bibliothèque (?imprimer=1)
  if (/[?&]imprimer=1/.test(location.search)) setTimeout(function () { window.print(); }, 400);

  // — Service worker : uniquement la structure publique
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('/sw.js').catch(function () {});
})();
