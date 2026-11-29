// Shared helpers for the community pages (no frameworks, no innerHTML with data).
(function () {
  'use strict';

  var CAT_LABEL = { lights: 'Lights', craft: 'Craft', encounter: 'Encounter', other: 'Other' };

  function el(tag, props, children) {
    var n = document.createElement(tag);
    if (props) Object.keys(props).forEach(function (k) {
      if (k === 'class') n.className = props[k];
      else if (k === 'text') n.textContent = props[k];
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), props[k]);
      else n.setAttribute(k, props[k]);
    });
    (children || []).forEach(function (c) { if (c) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }

  function fmtDate(iso) {
    if (!iso) return '';
    var d = new Date(iso.length === 10 ? iso + 'T00:00:00' : iso);
    if (isNaN(d)) return '';
    return d.toLocaleDateString(undefined, iso.length === 10 ? { year: 'numeric', month: 'long', day: 'numeric' } : { year: 'numeric', month: 'short', day: 'numeric' });
  }

  // Builds one experience card. opts.onReport(item) adds a Report button; opts.clamp truncates long stories.
  function card(item, opts) {
    opts = opts || {};
    var story = el('p', { class: 'exp-story' + (opts.clamp && item.story.length > 360 ? ' clamp' : ''), text: item.story });
    var meta = el('div', { class: 'exp-meta' }, [
      el('span', { class: 'tag ' + item.category, text: CAT_LABEL[item.category] || item.category }),
      item.event_date ? el('span', { text: 'Seen ' + fmtDate(item.event_date) }) : null,
      item.location_label ? el('span', { text: '📍 ' + item.location_label + ' (approx.)' }) : null,
      el('span', { text: 'by ' + (item.display_name ? '@' + item.display_name : 'Anonymous') })
    ]);
    var actions = el('div', { class: 'exp-actions' });
    if (opts.clamp && item.story.length > 360) {
      var more = el('button', { type: 'button', class: 'linkbtn', text: 'Read more' });
      more.addEventListener('click', function () {
        var open = story.classList.toggle('clamp') === false;
        more.textContent = open ? 'Show less' : 'Read more';
      });
      actions.appendChild(more);
    }
    if (opts.onReport) {
      actions.appendChild(el('button', { type: 'button', class: 'linkbtn', text: 'Report', onclick: function () { opts.onReport(item); } }));
    }
    return el('article', { class: 'card exp-card', 'data-id': item.id }, [meta, el('h3', { text: item.title }), story, actions.childElementCount ? actions : null]);
  }

  async function api(path, options) {
    var res = await fetch(path, options);
    var data = null;
    try { data = await res.json(); } catch (e) { /* non-JSON */ }
    if (!res.ok || !data || data.ok === false) {
      var err = new Error((data && data.error) || 'Request failed (' + res.status + ')');
      err.status = res.status;
      throw err;
    }
    return data;
  }

  window.PSN = { el: el, card: card, api: api, fmtDate: fmtDate, CAT_LABEL: CAT_LABEL };
})();
