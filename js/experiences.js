// /experiences — public archive with filters, pagination and reporting.
(function () {
  'use strict';
  var list = document.getElementById('list');
  var pager = document.getElementById('pager');
  var state = { page: 1, category: '', year: '', q: '', sort: 'newest' };
  var reportTarget = null;

  // Year filter: from this year back to 2000.
  var ySel = document.getElementById('f-year');
  for (var y = new Date().getFullYear(); y >= 2000; y--) ySel.appendChild(PSN.el('option', { value: String(y), text: String(y) }));

  function load() {
    list.setAttribute('aria-busy', 'true');
    var p = new URLSearchParams({ page: state.page, limit: 12, sort: state.sort === 'oldest' ? 'oldest' : 'newest' });
    if (state.category) p.set('category', state.category);
    if (state.year) p.set('year', state.year);
    if (state.q) p.set('q', state.q);
    PSN.api('/api/experiences?' + p.toString()).then(function (d) {
      list.replaceChildren();
      if (!d.items.length) {
        list.appendChild(PSN.el('div', { class: 'card empty span-all' }, [
          PSN.el('h3', { text: state.q || state.category || state.year ? 'Nothing matches those filters.' : 'No accounts published yet.' }),
          PSN.el('p', { class: 'muted', text: 'Accounts appear here after a human reads them first.' }),
          PSN.el('a', { class: 'btn primary', href: '/share', text: 'Share your experience' })
        ]));
      }
      d.items.forEach(function (it) { list.appendChild(PSN.card(it, { clamp: true, onReport: openReport })); });
      document.getElementById('count').textContent = d.total + (d.total === 1 ? ' account' : ' accounts');
      pager.replaceChildren();
      if (d.pages > 1) {
        var prev = PSN.el('button', { type: 'button', class: 'btn ghost small', text: '← Newer', onclick: function () { state.page--; load(); window.scrollTo({ top: 0 }); } });
        var next = PSN.el('button', { type: 'button', class: 'btn ghost small', text: 'Older →', onclick: function () { state.page++; load(); window.scrollTo({ top: 0 }); } });
        prev.disabled = d.page <= 1; next.disabled = d.page >= d.pages;
        pager.append(prev, PSN.el('span', { text: 'Page ' + d.page + ' of ' + d.pages }), next);
      }
    }).catch(function (e) {
      list.replaceChildren(PSN.el('div', { class: 'notice err span-all', text: 'Could not load accounts right now. ' + e.message }));
    }).finally(function () { list.removeAttribute('aria-busy'); });
  }

  document.getElementById('cats').addEventListener('click', function (e) {
    var b = e.target.closest('[data-cat]');
    if (!b) return;
    state.category = b.dataset.cat; state.page = 1;
    document.querySelectorAll('#cats .chip').forEach(function (c) { c.classList.toggle('active', c === b); });
    load();
  });
  ySel.addEventListener('change', function () { state.year = ySel.value; state.page = 1; load(); });
  document.getElementById('f-sort').addEventListener('change', function (e) { state.sort = e.target.value; state.page = 1; load(); });
  document.getElementById('f-form').addEventListener('submit', function (e) {
    e.preventDefault();
    state.q = document.getElementById('f-q').value.trim(); state.page = 1; load();
  });

  // ---- reporting ----
  var modal = document.getElementById('report-modal');
  var msg = document.getElementById('report-msg');
  function openReport(item) {
    reportTarget = item;
    document.getElementById('report-title').textContent = '“' + item.title + '”';
    msg.hidden = true;
    document.getElementById('report-send').disabled = false;
    modal.classList.add('open');
    document.getElementById('report-reason').focus();
  }
  function closeReport() { modal.classList.remove('open'); reportTarget = null; }
  document.getElementById('report-cancel').addEventListener('click', closeReport);
  modal.addEventListener('click', function (e) { if (e.target === modal) closeReport(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeReport(); });
  document.getElementById('report-form').addEventListener('submit', function (e) {
    e.preventDefault();
    if (!reportTarget) return;
    var btn = document.getElementById('report-send');
    btn.disabled = true;
    PSN.api('/api/reports', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: reportTarget.id, reason: document.getElementById('report-reason').value, details: document.getElementById('report-details').value })
    }).then(function (d) {
      msg.className = 'notice ok'; msg.textContent = 'Thank you. A moderator will review this.' + (d.hidden ? ' The account has been hidden while we look.' : '');
      msg.hidden = false;
      if (d.hidden) { var c = list.querySelector('[data-id="' + reportTarget.id + '"]'); if (c) c.remove(); }
      setTimeout(closeReport, 1800);
    }).catch(function (err) {
      msg.className = 'notice err'; msg.textContent = err.message; msg.hidden = false; btn.disabled = false;
    });
  });

  load();
})();
