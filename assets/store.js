// Cookbook store: reveals, sticky buy bar, bundle offer after "Buy" (Leffler's Simmerette move), sampler signup,
// source tagging on Stripe links (client_reference_id), Pinterest tag events. No dependencies.
(function () {
  var S = window.STORE || {};
  var pin = function () { if (S.tag && window.pintrk) window.pintrk.apply(null, arguments); };

  // ---- scroll reveals (once) ----
  var rv = document.querySelectorAll('.rv');
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -8% 0px' });
    rv.forEach(function (el) { io.observe(el); });
  } else rv.forEach(function (el) { el.classList.add('in'); });

  // ---- traffic source: remember utm_source/utm_medium/utm_campaign, pass to Stripe as client_reference_id ----
  var src = '', utm = {}, KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'];
  try {
    var q = new URLSearchParams(location.search);
    if (q.get('utm_source')) {
      KEYS.forEach(function (k) { if (q.get(k)) utm[k] = q.get(k).slice(0, 80); });
      sessionStorage.setItem('utm', JSON.stringify(utm));
    } else utm = JSON.parse(sessionStorage.getItem('utm') || '{}');
  } catch (e) {}
  // backup tag that privacy tools don't strip: ?s=<medium>-<campaign>, e.g. s=paid-test1 (pin links carry both)
  try {
    var s = new URLSearchParams(location.search).get('s');
    if (!utm.utm_source && s) {
      var parts = s.replace(/[^a-z0-9-]/gi, '').split('-');
      utm = { utm_source: 'pinterest', utm_medium: parts[0] || 'unknown', utm_campaign: parts.slice(1).join('-') || 'none' };
      sessionStorage.setItem('utm', JSON.stringify(utm));
    }
  } catch (e) {}
  if (!utm.utm_source && document.referrer && /pinterest\./.test(document.referrer)) utm = { utm_source: 'pinterest', utm_medium: 'organic' };
  src = KEYS.map(function (k) { return utm[k]; }).filter(Boolean).join('_').replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 190) || 'direct';
  // Gumroad reads utm_* tags in its analytics; Stripe Payment Links read client_reference_id.
  function tag(href) {
    try {
      var u = new URL(href, location.href);
      if (S.provider === 'gumroad') KEYS.forEach(function (k) { if (utm[k]) u.searchParams.set(k, utm[k]); });
      else u.searchParams.set('client_reference_id', src);
      return u.toString();
    } catch (e) { return href; }
  }
  document.querySelectorAll('a[data-checkout]').forEach(function (a) { if (a.getAttribute('href') !== '#') a.href = tag(a.href); });

  // ---- buy: offer the bundle first (single books only), then go to Stripe ----
  var dlg = document.getElementById('offer');
  document.addEventListener('click', function (ev) {
    var a = ev.target.closest && ev.target.closest('a[data-checkout]');
    if (!a) return;
    if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.button > 0) return;   // let new-tab clicks through
    // A choice inside the offer: the Buy tap that opened it was already counted, so don't count it twice.
    if (dlg && dlg.contains(a)) return;
    pin('track', 'addtocart', { value: +a.dataset.price, order_quantity: 1, currency: 'USD', product_id: a.dataset.slug });
    // A single book on a book page: show the bundle offer once per visit, then the buyer picks (Simmerette).
    var bundleSlug = dlg && dlg.querySelector('a[data-checkout]').dataset.slug, seen = false;
    try { seen = sessionStorage.getItem('offer'); } catch (e) {}
    if (dlg && typeof dlg.showModal === 'function' && a.dataset.slug !== bundleSlug && !seen) {
      ev.preventDefault();
      try { sessionStorage.setItem('offer', '1'); } catch (e) {}
      dlg.showModal();
    }
  });
  if (dlg) dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });

  // ---- inline choice: this book vs all 3 (keeps the Buy button and sticky bar in sync) ----
  var buy = document.getElementById('buy');
  var stickyBtn = document.querySelector('#sticky-buy .btn'), stickyPrice = document.querySelector('#sticky-buy span');
  function pick(inp) {
    var p = inp.dataset.price, label = (inp.closest('.best') ? 'Get all 3 · $' : 'Buy now · $') + p;
    [buy, stickyBtn].forEach(function (b) {
      if (!b) return;
      b.dataset.slug = inp.dataset.slug; b.dataset.price = p;
      if (inp.dataset.link) { b.href = tag(inp.dataset.link); b.classList.remove('is-off'); b.removeAttribute('aria-disabled'); b.textContent = b === buy ? label : 'Buy · $' + p; }
    });
    if (stickyPrice) stickyPrice.textContent = '$' + p + (inp.closest('.best') ? ' · all 3 books' : ' · instant PDF');
  }
  document.querySelectorAll('.choose input').forEach(function (i) { i.addEventListener('change', function () { pick(i); }); });

  // ---- sticky buy bar after the main button scrolls away ----
  var bar = document.getElementById('sticky-buy');
  var main = document.querySelector('.pdp-head .btn, .hero .btn');
  if (bar && main && 'IntersectionObserver' in window) {
    new IntersectionObserver(function (es) {
      var on = !es[0].isIntersecting;
      bar.classList.toggle('on', on); bar.setAttribute('aria-hidden', on ? 'false' : 'true'); bar.inert = !on;
    }).observe(main);
  }

  // ---- sampler signup: post to Apps Script (Sheet + email), then show download + bundle offer ----
  document.querySelectorAll('form[data-signup]').forEach(function (f) {
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var em = f.email.value.trim(), err = f.querySelector('.signup-err');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em)) { err.hidden = false; f.email.focus(); return; }
      err.hidden = true;
      var btn = f.querySelector('button'); btn.disabled = true; btn.textContent = 'Sending…';
      var done = function (ok) {
        f.hidden = true;
        var d = f.nextElementSibling; d.hidden = false;
        d.querySelector(ok ? '.sent-ok' : '.sent-no').hidden = false;
        if (ok) pin('track', 'lead', { lead_type: 'sampler' });
        try { localStorage.setItem('signed', '1'); } catch (e) {}
      };
      if (!S.endpoint) { console.warn('[store] demo mode: no signup endpoint set'); return done(false); }
      // Apps Script web apps answer simple text/plain POSTs with a readable JSON body (after a redirect).
      fetch(S.endpoint, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ email: em, brand: S.brand, ref: f.dataset.where, utm: src }) })
        .then(function (r) { return r.json(); })
        .then(function (j) { done(!!(j && j.ok)); }, function () { done(false); });
    });
  });

  // ---- gallery: "1 / 4" counter and tap-to-zoom ----
  var sl = document.getElementById('slides'), gn = document.getElementById('gal-n');
  if (sl && gn) sl.addEventListener('scroll', function () {
    var w = sl.firstElementChild ? sl.firstElementChild.getBoundingClientRect().width + 14 : 1;
    gn.textContent = Math.min(sl.children.length, Math.round(sl.scrollLeft / w) + 1);
  }, { passive: true });
  document.querySelectorAll('.zoom').forEach(function (b) {
    b.addEventListener('click', function () {
      var d = document.createElement('dialog'); d.className = 'lightbox';
      d.innerHTML = '<form method="dialog"><button aria-label="Close">×</button></form><img alt="" src="' + b.dataset.full + '">';
      document.body.appendChild(d); d.addEventListener('close', function () { d.remove(); });
      d.addEventListener('click', function (e) { if (e.target === d) d.close(); });
      d.showModal();
    });
  });

  // ---- came from a recipe pin: /books/<book>.html?r=<recipe-slug> -> point at that recipe in the list ----
  try {
    var r = new URLSearchParams(location.search).get('r');
    var row = r && document.querySelector('.rlist li[data-r="' + r.replace(/[^a-z0-9-]/g, '') + '"]');
    var note = document.getElementById('came-from');
    if (row && note) {
      row.classList.add('hit');
      note.textContent = 'The recipe you saw, ' + row.dataset.t + ', is #' + ('0' + row.dataset.n).slice(-2) + ' in this book, with ' + (row.parentNode.querySelectorAll('li[data-r]').length - 1) + ' more like it.';
      note.hidden = false;
    }
  } catch (e) {}

  // ---- free-sampler pop-up after ~12 s, once per visit (Leffler's workout fix: "Try your first week on us") ----
  var pop = document.getElementById('sampler-pop');
  if (pop && typeof pop.showModal === 'function') {
    var seen = false;
    try { seen = sessionStorage.getItem('pop') || localStorage.getItem('signed'); } catch (e) {}
    var t0 = Date.now(), fired = false;
    var maybe = function () {
      if (seen || fired || document.hidden || Date.now() - t0 < 10000) return;
      var h = document.documentElement, depth = (h.scrollTop + innerHeight) / h.scrollHeight;
      if (depth < 0.5) return;
      fired = true; try { sessionStorage.setItem('pop', '1'); } catch (e) {}
      pop.showModal();
    };
    if (!seen) { addEventListener('scroll', maybe, { passive: true }); setInterval(maybe, 2000); }
    pop.addEventListener('click', function (e) { if (e.target === pop) pop.close(); });
  }

  // ---- thanks page: Stripe redirects to /thanks.html?p=<slug>&f=<Drive folder id> ----
  if (document.body.dataset.page === 'thanks') {
    var qp = new URLSearchParams(location.search), slug = qp.get('p') || '', fid = qp.get('f') || '';
    var info = (window.THANKS || {})[slug];
    if (info) document.getElementById('t-title').textContent = info[0] + ' is ready';
    if (/^[A-Za-z0-9_-]{20,80}$/.test(fid)) {
      document.getElementById('t-link').href = 'https://drive.google.com/drive/folders/' + fid;
      document.getElementById('t-link').target = '_blank';
    }
    if (info && slug !== window.BUNDLE) document.getElementById('t-up').hidden = false;
    var key = 'pin_ck_' + slug + fid;   // fire the purchase event once per order page, not on every revisit
    try { if (info && /^[A-Za-z0-9_-]{20,80}$/.test(fid) && !localStorage.getItem(key)) { pin('track', 'checkout', { event_id: 'ck-' + slug + '-' + Date.now(), value: info[1], order_quantity: 1, currency: 'USD', product_id: slug }); localStorage.setItem(key, '1'); } } catch (e) {}
  }
})();
