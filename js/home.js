// Home page: show the latest approved community accounts (silently hides the block if unavailable).
(function () {
  'use strict';
  var box = document.getElementById('latest');
  if (!box) return;
  PSN.api('/api/experiences?limit=3').then(function (d) {
    if (!d.items.length) {
      box.appendChild(PSN.el('div', { class: 'card empty span-all' }, [
        PSN.el('h3', { text: 'The archive is just opening.' }),
        PSN.el('p', { class: 'muted', text: 'Be one of the first to share what you saw.' }),
        PSN.el('a', { class: 'btn primary', href: '/share', text: 'Share your experience' })
      ]));
      return;
    }
    d.items.forEach(function (it) { box.appendChild(PSN.card(it, { clamp: true })); });
  }).catch(function () {
    var s = document.getElementById('latest-section');
    if (s) s.hidden = true;
  });
})();
