// Psykter · Community Hub — shared site chrome: navigation, footer, Eko7 launcher.
// Include right after <body>:  <script src="js/navbar.js?v=8"></script>
// (or ../js/navbar.js from a subfolder). Renders the SAME menu + footer on every page;
// edit this file to change them everywhere. Bump the ?v= number in every page when it changes
// (the live site otherwise caches the old copy — see _headers).

(function () {
  'use strict';

  // Site root derived from this script's own URL (navbar.js lives in js/),
  // so links resolve correctly from pages at any depth.
  var ROOT = new URL('../', document.currentScript.src).href;

  // `path` is the clean URL (Cloudflare Pages serves /share for share.html).
  var LINKS = [
    { label: 'Home',        path: '' },
    { label: 'Experiences', path: 'experiences' },
    { label: 'Stories',     path: 'stories' },
    { label: 'Gallery',     path: 'gallery' },
    { label: 'About',       path: 'about' }
  ];
  var CTA = { label: 'Share yours', path: 'share' };

  var YT = 'https://www.youtube.com/@Psykter-mu2tp';
  var X = 'https://x.com/AlienPsykter';

  // Current page key, e.g. "experiences" for /experiences or /experiences.html; "" for home.
  var cur = location.pathname.replace(/\/index\.html$/, '/').replace(/\.html$/, '').split('/').filter(Boolean).pop() || '';
  if (location.pathname.indexOf('/templates/') !== -1) cur = 'stories';
  if (location.pathname.indexOf('/play/') !== -1) cur = 'stories';

  // Make sure the shared stylesheet is present (new pages link it in <head>; legacy pages get it here).
  if (!document.querySelector('link[href*="css/site.css"]')) {
    var l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = ROOT + 'css/site.css?v=8';
    document.head.appendChild(l);
  }

  function a(link, extra, closeMenu) {
    var href = ROOT + link.path;
    var cls = [];
    if (link.path === cur) cls.push('psn-active');
    if (extra) cls.push(extra);
    return '<a href="' + href + '"' + (cls.length ? ' class="' + cls.join(' ') + '"' : '') + (closeMenu ? ' data-psn="menu"' : '') + '>' + link.label + '</a>';
  }

  function buildNav() {
    var desktop = '', mobile = '';
    LINKS.forEach(function (link) {
      desktop += a(link);
      mobile += a(link, '', true);
    });
    desktop += a(CTA, 'psn-cta');
    mobile += a(CTA, 'psn-cta', true);
    return '<nav id="navbar" class="psn-nav" aria-label="Main">'
      + '<div class="psn-inner">'
      + '<a href="' + ROOT + '" class="psn-brand"><img src="' + ROOT + 'assets/profile-dark-800.png" alt="" /><span>Psykter<small> · Community Hub</small></span></a>'
      + '<div class="psn-links">' + desktop + '</div>'
      + '<button type="button" data-psn="menu" class="psn-burger" aria-label="Menu" aria-controls="mobile-menu">☰</button>'
      + '</div>'
      + '<div id="mobile-menu" class="psn-mobile"><div class="psn-m-inner">' + mobile + '</div></div>'
      + '</nav>';
  }

  function familyRow() {
    return '<div class="psn-f-family">Part of Psykter: <a href="https://psykter.us" rel="noopener">Field Station (psykter.us)</a> · <a href="https://psykter.net" rel="noopener">Community Hub (psykter.net)</a> · <a href="https://psykter.space" rel="noopener">BRIDGE (psykter.space)</a> · <a href="https://psykters.space" rel="noopener">EKO7 Console (psykters.space)</a></div>';
  }

  function buildFooter() {
    return '<footer class="psn-footer">'
      + '<div class="psn-f-inner">'
      + '<div><div class="psn-f-brand">Psykter · Community Hub</div>'
      + '<p>From the cosmos to your imagination. A quiet corner of the internet for people who look up, and for what looks back.</p>'
      + '<p>Contact: <a class="psn-inline" href="mailto:findme@psykter.net">findme@psykter.net</a></p></div>'
      + '<div><h4>Explore</h4>' + a(LINKS[1]) + a(LINKS[2]) + a(LINKS[3]) + a(LINKS[4]) + '</div>'
      + '<div><h4>Community</h4><a href="' + ROOT + 'share">Share your experience</a><a href="' + ROOT + 'guidelines">Community guidelines</a><a href="' + ROOT + 'delete">Delete my post</a><a href="' + ROOT + 'privacy">Privacy</a><a href="' + ROOT + 'terms">Terms of use</a></div>'
      + '<div><h4>Follow</h4><a href="' + YT + '" target="_blank" rel="noopener">YouTube · @Psykter-mu2tp</a><a href="' + X + '" target="_blank" rel="noopener">X · @AlienPsykter</a></div>'
      + '</div>'
      + familyRow()
      + '<div class="psn-f-base">© Psykter. Accounts shared by community members are personal, unverified accounts, not facts or endorsements. 18+ only.</div>'
      + '</footer>';
  }

  window.psnToggleMobileMenu = function () {
    var menu = document.getElementById('mobile-menu');
    if (menu) menu.classList.toggle('psn-open');
  };

  var EKO_MODAL = ''
    + '<div id="eko7-modal" role="dialog" aria-label="Eko7 chat"><div class="eko-box">'
    + '<div class="eko-head"><span class="eko-emoji">🪐</span><div class="eko-title"><h3>Eko7 · Live Transmission</h3><p>Cosmic guide · Always listening</p></div>'
    + '<button type="button" class="eko-close" aria-label="Close" data-psn="eko-close">×</button></div>'
    + '<div id="eko7-messages"></div>'
    + '<div class="eko-foot"><input id="eko7-input" type="text" maxlength="300" placeholder="Send a signal to Eko7..." />'
    + '<button type="button" class="eko-send" data-psn="eko-send">Send</button></div>'
    + '</div></div>'
    + '<button type="button" id="eko7-launch" data-psn="eko-open">🪐 Eko7</button>';

  function ensureEko7() {
    // Legacy pages ship an older Tailwind-styled modal; replace it with the shared one.
    var old = document.getElementById('eko7-modal');
    if (old) old.remove();
    var oldLaunch = document.getElementById('eko7-launch');
    if (oldLaunch) oldLaunch.remove();
    document.body.insertAdjacentHTML('beforeend', EKO_MODAL);
    var input = document.getElementById('eko7-input');
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && typeof window.sendToEko7 === 'function') window.sendToEko7();
    });
    document.getElementById('eko7-modal').addEventListener('click', function (e) {
      if (e.target.id === 'eko7-modal') window.closeEko7Chat && window.closeEko7Chat();
    });
    if (typeof window.openEko7Chat !== 'function') {
      var s = document.createElement('script');
      s.src = ROOT + 'js/eko7-chat.js?v=8';
      document.body.appendChild(s);
    }
  }

  // One delegated click handler (no inline onclick attributes, so a strict CSP works).
  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('[data-psn]');
    if (!t) return;
    var k = t.getAttribute('data-psn');
    if (k === 'menu') window.psnToggleMobileMenu();
    else if (k === 'eko-open' && window.openEko7Chat) window.openEko7Chat();
    else if (k === 'eko-close' && window.closeEko7Chat) window.closeEko7Chat();
    else if (k === 'eko-send' && window.sendToEko7) window.sendToEko7();
  });

  function ready() {
    // Footer: only if the page does not already ship its own <footer>.
    if (!document.querySelector('footer')) document.body.insertAdjacentHTML('beforeend', buildFooter());
    // Pages with their own minimal footer (e.g. the arcade game) still get the family row.
    else if (!document.querySelector('.psn-f-family')) document.body.insertAdjacentHTML('beforeend', '<div class="psn-f-standalone">' + familyRow() + '</div>');
    ensureEko7();
  }

  document.body.insertAdjacentHTML('afterbegin', buildNav());
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready);
  else ready();
})();
