// /delete — remove your own post with the private delete code.
(function () {
  'use strict';
  var form = document.getElementById('delete-form');
  var box = document.getElementById('status');
  var input = document.getElementById('code');
  var btn = document.getElementById('del-btn');
  function show(kind, text) { box.className = 'notice ' + kind; box.textContent = text; box.hidden = false; }
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    box.hidden = true;
    if (!document.getElementById('sure').checked) { show('err', 'Please tick the box to confirm. Deleting cannot be undone.'); return; }
    btn.disabled = true;
    PSN.api('/api/delete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: input.value }) })
      .then(function () {
        form.hidden = true;
        show('ok', 'Done. Your post has been permanently deleted. It may take up to a minute to disappear from cached pages.');
      })
      .catch(function (err) { show('err', err.message); btn.disabled = false; });
  });
})();
