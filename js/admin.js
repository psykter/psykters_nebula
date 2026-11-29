// /admin — moderation UI. Protected by Cloudflare Access (see COMMUNITY_PLAN.md); all data via /api/admin/*.
(function () {
  'use strict';
  var items = document.getElementById('items');
  var msg = document.getElementById('msg');
  var tab = 'pending';

  function flash(kind, text) { msg.className = 'notice ' + kind; msg.textContent = text; msg.hidden = false; }

  function post(url, body) {
    return PSN.api(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  }

  function kv(pairs) {
    return PSN.el('div', { class: 'kv' }, pairs.filter(Boolean).map(function (p) { return PSN.el('span', { text: p }); }));
  }

  function btn(label, cls, fn) { return PSN.el('button', { type: 'button', class: 'btn small ' + cls, text: label, onclick: fn }); }

  function act(id, action, note) {
    return post('/api/admin/submissions/' + id, { action: action, note: note || '' })
      .then(function () { flash('ok', 'Done: ' + action); load(); })
      .catch(function (e) { flash('err', e.message); });
  }

  function submissionCard(it) {
    var note = PSN.el('input', { class: 'input', placeholder: 'Moderator note (optional, private)', maxlength: '300' });
    var buttons = PSN.el('div', { class: 'btn-row' });
    if (it.status !== 'approved') buttons.appendChild(btn(it.status === 'flagged' ? 'Restore (approve)' : 'Approve', 'good', function () { act(it.id, 'approve', note.value); }));
    if (it.status === 'approved') buttons.appendChild(btn('Unpublish', 'ghost', function () { act(it.id, 'unpublish', note.value); }));
    if (it.status !== 'rejected' && it.status !== 'approved') buttons.appendChild(btn('Decline', 'ghost', function () { act(it.id, 'reject', note.value); }));
    buttons.appendChild(btn('Delete forever', 'danger', function () { if (confirm('Permanently delete this submission?')) act(it.id, 'delete'); }));
    return PSN.el('article', { class: 'card admin-item' }, [
      kv([it.category, it.status, 'submitted ' + it.created_at, it.event_date && 'seen ' + it.event_date, it.location_label && 'place: ' + it.location_label,
          it.lat_cell != null && 'cell: ' + it.lat_cell + ', ' + it.lon_cell, 'handle: ' + (it.display_name || '(anonymous)'),
          it.contact_email && 'PRIVATE email: ' + it.contact_email, it.open_reports ? it.open_reports + ' open report(s)' : null, it.moderator_note && 'note: ' + it.moderator_note]),
      PSN.el('h3', { text: it.title }),
      PSN.el('pre', { text: it.story }),
      note, buttons
    ]);
  }

  function reportCard(r) {
    return PSN.el('article', { class: 'card admin-item' }, [
      kv(['report #' + r.id, r.reason, r.created_at, 'post is ' + r.experience_status]),
      PSN.el('h3', { text: r.title }),
      PSN.el('pre', { text: r.story.slice(0, 600) + (r.story.length > 600 ? '…' : '') }),
      r.details ? PSN.el('p', { class: 'muted', text: 'Reporter says: ' + r.details }) : null,
      PSN.el('div', { class: 'btn-row' }, [
        btn('Unpublish post', 'danger', function () { act(r.experience_id, 'unpublish', 'Reported: ' + r.reason); }),
        btn('Keep post (dismiss)', 'good', function () { post('/api/admin/reports/' + r.id, { action: 'dismiss' }).then(function () { load(); }).catch(function (e) { flash('err', e.message); }); })
      ])
    ]);
  }

  function load() {
    items.replaceChildren();
    var url = tab === 'reports' ? '/api/admin/reports' : '/api/admin/submissions?status=' + tab;
    PSN.api(url).then(function (d) {
      msg.hidden = true;
      if (d.counts) ['pending', 'flagged', 'approved', 'rejected'].forEach(function (s) {
        var n = document.getElementById('n-' + s); if (n) n.textContent = '(' + (d.counts[s] || 0) + ')';
      });
      var pg = d.purged ? d.purged.posts_deleted + d.purged.reports_deleted : 0;
      if (pg) flash('info', 'Retention clean-up removed ' + d.purged.posts_deleted + ' expired post(s) and ' + d.purged.reports_deleted + ' resolved report(s).');
      if (!d.items.length) items.appendChild(PSN.el('div', { class: 'card empty', text: 'Nothing here. 🎉' }));
      d.items.forEach(function (it) { items.appendChild(tab === 'reports' ? reportCard(it) : submissionCard(it)); });
    }).catch(function (e) { flash('err', e.message); });
  }

  document.getElementById('tabs').addEventListener('click', function (e) {
    var b = e.target.closest('[data-tab]'); if (!b) return;
    tab = b.dataset.tab;
    document.querySelectorAll('#tabs .chip').forEach(function (c) { c.classList.toggle('active', c === b); });
    load();
  });
  document.getElementById('who').textContent = 'moderator';
  load();
})();
