// /share — experience submission form with Turnstile.
(function () {
  'use strict';
  var form = document.getElementById('share-form');
  var statusBox = document.getElementById('status');
  var submit = document.getElementById('submit');
  var tsToken = null, tsWidget = null;
  var geo = null; // {lat, lon} already rounded to 0.25° (~25 km) on this device

  // Live character counters.
  [['story', 'story-count', 5000], ['title', 'title-count', 120]].forEach(function (t) {
    var i = document.getElementById(t[0]), c = document.getElementById(t[1]);
    var u = function () { c.textContent = i.value.length + ' / ' + t[2]; };
    i.addEventListener('input', u); u();
  });
  document.getElementById('eventDate').max = new Date().toISOString().slice(0, 10);

  function show(kind, text) {
    statusBox.className = 'notice ' + kind;
    statusBox.textContent = text;
    statusBox.hidden = false;
    statusBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  // Optional approximate location. We round to 0.25° (about 25 km) BEFORE it leaves the device; the server
  // snaps again to a grid cell and never stores the raw value.
  document.getElementById('geo-btn').addEventListener('click', function () {
    var note = document.getElementById('geo-note');
    if (!navigator.geolocation) { note.textContent = 'Location is not available in this browser. Type a city instead.'; return; }
    note.textContent = 'Asking your browser…';
    navigator.geolocation.getCurrentPosition(function (p) {
      geo = { lat: Math.round(p.coords.latitude * 4) / 4, lon: Math.round(p.coords.longitude * 4) / 4 };
      note.textContent = 'Saved a blurred area (about 25 km wide). Your exact position was not sent.';
    }, function () {
      note.textContent = 'Could not get your location. That is fine, just type a city instead.';
    }, { maximumAge: 600000, timeout: 10000 });
  });

  // Turnstile: load config, then the widget script.
  PSN.api('/api/config').then(function (cfg) {
    if (!cfg.turnstileSiteKey || /^REPLACE_/.test(cfg.turnstileSiteKey)) {
      show('err', 'Submissions are not switched on yet. Please check back soon.');
      submit.disabled = true;
      return;
    }
    window.__tsReady = function () {
      tsWidget = window.turnstile.render('#turnstile', {
        sitekey: cfg.turnstileSiteKey, theme: 'dark',
        callback: function (t) { tsToken = t; },
        'expired-callback': function () { tsToken = null; },
        'error-callback': function () { tsToken = null; }
      });
    };
    var s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=__tsReady';
    s.async = true; s.defer = true;
    document.head.appendChild(s);
  }).catch(function () {
    show('err', 'Could not reach the server. Please try again in a moment.');
    submit.disabled = true;
  });

  var copyBtn = document.getElementById('copy-code');
  if (copyBtn) copyBtn.addEventListener('click', function () {
    var code = document.getElementById('delete-code').textContent;
    if (navigator.clipboard) navigator.clipboard.writeText(code).then(function () { copyBtn.textContent = 'Copied'; }, function () { copyBtn.textContent = 'Select and copy it'; });
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    statusBox.hidden = true;
    var fd = new FormData(form);
    // Check the basics here first so a typo never wastes the one-time human-check token.
    var problem = null;
    if (String(fd.get('title') || '').trim().length < 4) problem = 'Please add a title (at least 4 characters).';
    else if (!fd.get('category')) problem = 'Please choose a category.';
    else if (String(fd.get('story') || '').trim().length < 80) problem = 'Please tell a little more (at least 80 characters).';
    else if (fd.get('confirm18') !== 'on') problem = 'You must confirm that you are 18 or older.';
    else if (fd.get('agreeGuidelines') !== 'on') problem = 'Please agree to the community guidelines, terms and privacy policy.';
    else if (fd.get('agreePublic') !== 'on') problem = 'Please confirm you understand your account will be public if approved.';
    else if (!tsToken) problem = 'Please complete the human check first.';
    if (problem) { show('err', problem); return; }
    var payload = {
      title: fd.get('title'), story: fd.get('story'), eventDate: fd.get('eventDate') || null,
      category: fd.get('category'), locationLabel: fd.get('locationLabel'), displayName: fd.get('displayName'),
      contactEmail: fd.get('contactEmail'), website: fd.get('website'),
      confirm18: fd.get('confirm18') === 'on', agreeGuidelines: fd.get('agreeGuidelines') === 'on', agreePublic: fd.get('agreePublic') === 'on',
      turnstileToken: tsToken
    };
    if (geo) { payload.lat = geo.lat; payload.lon = geo.lon; }
    submit.disabled = true; submit.textContent = 'Sending…';
    PSN.api('/api/submissions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      .then(function (d) {
        form.hidden = true;
        // Shown once; only a hash of it is stored on the server.
        document.getElementById('delete-code').textContent = d.deleteCode || '';
        document.getElementById('thanks').hidden = false;
        window.scrollTo({ top: 0, behavior: 'smooth' });
      })
      .catch(function (err) {
        show('err', err.message);
        submit.disabled = false; submit.textContent = 'Send for review';
        if (window.turnstile && tsWidget !== null) { window.turnstile.reset(tsWidget); tsToken = null; }
      });
  });
})();
