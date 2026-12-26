/* Time Sync page: every node whose advert offers time, with its stratum, when
 * that advert was heard, its public key (for `set timesync.trust`) and how far
 * its clock is from the observers'. */
(function () {
  'use strict';

  const REFRESH_MS = 30000;
  const HOUR = 3600000;

  // Joins the time nodes from /api/nodes with the fleet clock skew answer.
  function buildRows(nodes, skews) {
    const byKey = {};
    (skews || []).forEach(s => { byKey[String(s.pubkey).toLowerCase()] = s; });
    return (nodes || []).filter(n => Number(n.time_stratum) > 0).map(n => {
      const s = byKey[String(n.public_key).toLowerCase()];
      const offset = s ? (s.recentMedianSkewSec ?? s.lastSkewSec) : null;
      return {
        name: n.name || '',
        key: n.public_key,
        role: n.role || '',
        stratum: Number(n.time_stratum),
        updated: Date.parse(n.time_advert_at) || 0,
        offset: typeof offset === 'number' ? offset : null,
        drift: s && typeof s.driftPerDaySec === 'number' && s.sampleCount > 1 ? s.driftPerDaySec : null,
        samples: s ? s.sampleCount : 0,
      };
    });
  }

  function filterRows(rows, f, now) {
    const q = (f.q || '').trim().toLowerCase();
    return rows.filter(r =>
      (!q || r.name.toLowerCase().includes(q) || r.key.toLowerCase().includes(q)) &&
      (!f.type || (f.type === 'source') === (r.stratum === 1)) &&
      (!f.stratum || r.stratum === Number(f.stratum)) &&
      (!f.role || r.role === f.role) &&
      (!f.age || now - r.updated <= Number(f.age) * HOUR));
  }

  // Missing values sort last in either direction.
  function sortRows(rows, col, dir) {
    return rows.slice().sort((a, b) => {
      const x = a[col], y = b[col];
      if (x === null || y === null) return (x === null) - (y === null);
      const c = typeof x === 'string' ? x.localeCompare(y) : x - y;
      return c * dir || a.name.localeCompare(b.name);
    });
  }

  function formatOffset(sec) {
    if (sec === null || sec === undefined) return '—';
    const abs = Math.abs(sec);
    const sign = sec > 0 ? '+' : sec < 0 ? '−' : '';
    if (abs < 120) return sign + (Math.round(abs * 10) / 10) + ' s';
    if (abs < 7200) return sign + Math.round(abs / 60) + ' min';
    if (abs < 172800) return sign + Math.round(abs / 3600) + ' h';
    return sign + Math.round(abs / 86400) + ' d';
  }

  function summarize(rows, now) {
    const offsets = rows.filter(r => r.offset !== null).map(r => Math.abs(r.offset)).sort((a, b) => a - b);
    const mid = Math.floor(offsets.length / 2);
    return {
      sources: rows.filter(r => r.stratum === 1).length,
      relays: rows.filter(r => r.stratum > 1).length,
      recent: rows.filter(r => now - r.updated <= 24 * HOUR).length,
      maxStratum: rows.reduce((m, r) => Math.max(m, r.stratum), 0),
      medianOffset: offsets.length ? (offsets.length % 2 ? offsets[mid] : (offsets[mid - 1] + offsets[mid]) / 2) : null,
    };
  }

  window.TimeSync = { buildRows, filterRows, sortRows, formatOffset, summarize };

  const COLS = [
    ['name', 'Name'], ['stratum', 'Stratum'], ['updated', 'Last updated'], ['key', 'Public key'],
    ['offset', 'Clock offset'], ['drift', 'Drift / day'], ['samples', 'Adverts'], ['role', 'Role'],
  ];

  let rows = [];
  let filters = {};
  let sortCol = 'stratum';
  let sortDir = 1;
  let timer = null;
  let root = null;

  const esc = s => escapeHtml(s);
  const $ = sel => root && root.querySelector(sel);

  function card(label, value) {
    return `<div class="ts-card"><div class="ts-value">${esc(value)}</div><div class="ts-label">${esc(label)}</div></div>`;
  }

  // Keeps a select's choices in step with the data without losing the selection.
  function fillSelect(sel, values, all, label) {
    const el = $(sel);
    const current = el.value;
    if (current && !values.map(String).includes(current)) values = values.concat(current);
    el.innerHTML = `<option value="">${all}</option>` +
      values.map(v => `<option value="${esc(v)}">${esc(label(v))}</option>`).join('');
    el.value = current;
  }

  function render() {
    if (!root) return;
    const now = Date.now();
    const s = summarize(rows, now);
    $('.ts-cards').innerHTML =
      card('Sources', s.sources) + card('Relays', s.relays) + card('Updated in 24 h', s.recent) +
      card('Highest stratum', s.maxStratum || '—') +
      card('Median clock offset', s.medianOffset === null ? '—' : formatOffset(s.medianOffset).replace(/^\+/, ''));
    fillSelect('[data-f="stratum"]', [...new Set(rows.map(r => r.stratum))].sort((a, b) => a - b), 'Any stratum', v => 'Stratum ' + v);
    fillSelect('[data-f="role"]', [...new Set(rows.map(r => r.role).filter(Boolean))].sort(), 'Any role', v => v);

    const shown = sortRows(filterRows(rows, filters, now), sortCol, sortDir);
    const head = COLS.map(([col, label]) =>
      `<th scope="col" aria-sort="${col === sortCol ? (sortDir > 0 ? 'ascending' : 'descending') : 'none'}">` +
      `<button type="button" data-sort="${col}">${label}${col === sortCol ? (sortDir > 0 ? ' ▲' : ' ▼') : ''}</button></th>`).join('');
    const body = shown.map(r => `<tr>
      <td><a href="#/nodes/${encodeURIComponent(r.key)}">${esc(r.name || r.key.slice(0, 8))}</a></td>
      <td><span class="badge time-badge">${r.stratum === 1 ? 'Source' : 'Relay'} · ${r.stratum}</span></td>
      <td>${r.updated ? esc(timeAgo(new Date(r.updated).toISOString())) + `<div class="text-muted">${esc(new Date(r.updated).toLocaleString())}</div>` : '—'}</td>
      <td class="ts-key"><button type="button" class="btn-icon" data-copy="${esc(r.key)}">Copy</button> <code>${esc(r.key)}</code></td>
      <td>${esc(formatOffset(r.offset))}</td>
      <td>${esc(formatOffset(r.drift))}</td>
      <td>${r.samples || '—'}</td>
      <td>${esc(r.role)}</td>
    </tr>`).join('');
    $('.ts-table').innerHTML = shown.length
      ? `<table class="data-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`
      : `<div class="text-muted ts-empty">${rows.length ? 'No time nodes match these filters.' : 'No time nodes heard yet. A node appears once an observer hears an advert from it with time sync on.'}</div>`;
    $('.count').textContent = `${shown.length} of ${rows.length}`;
  }

  async function load() {
    const mine = root;
    try {
      // Clock offsets are extra: the list still shows without them.
      const [nodes, skews] = await Promise.all([
        api('/nodes?time=any&limit=2000', { bust: true }),
        api('/nodes/clock-skew', { bust: true }).catch(() => []),
      ]);
      if (root !== mine) return;
      rows = buildRows(nodes.nodes, skews);
      $('.ts-error').textContent = '';
      render();
    } catch (e) {
      if (root === mine) $('.ts-error').textContent = 'Could not load time nodes: ' + e.message;
    }
  }

  function onInput(e) {
    const f = e.target.getAttribute('data-f');
    if (!f) return;
    filters[f] = e.target.value;
    render();
  }

  function onClick(e) {
    const sort = e.target.closest('[data-sort]');
    if (sort) {
      const col = sort.getAttribute('data-sort');
      sortDir = col === sortCol ? -sortDir : (col === 'updated' ? -1 : 1);
      sortCol = col;
      render();
      return;
    }
    const copy = e.target.closest('[data-copy]');
    if (copy) {
      window.copyToClipboard(copy.getAttribute('data-copy'),
        () => { copy.textContent = 'Copied'; }, () => { copy.textContent = 'Copy failed'; });
    }
  }

  function init(app) {
    filters = {};
    app.innerHTML = `<div class="observers-page ts-page">
      <div class="page-header"><h2>Time Sync <span class="count"></span></h2></div>
      <div class="ts-cards"></div>
      <div class="ts-filters">
        <input type="search" data-f="q" placeholder="Name or public key" aria-label="Search name or public key">
        <select data-f="type" aria-label="Type"><option value="">Sources and relays</option><option value="source">Sources</option><option value="relay">Relays</option></select>
        <select data-f="stratum" aria-label="Stratum"></select>
        <select data-f="role" aria-label="Role"></select>
        <select data-f="age" aria-label="Last updated"><option value="">Updated any time</option><option value="1">Last hour</option><option value="24">Last 24 hours</option><option value="168">Last 7 days</option></select>
      </div>
      <div class="ts-error" role="alert"></div>
      <div class="ts-table"><div class="text-muted ts-empty">Loading…</div></div>
      <p class="text-muted ts-note">Last updated is when the latest advert offering time was heard. Clock offset compares the time in the node's adverts with when observers heard them; + means the node is ahead.</p>
    </div>`;
    root = app.querySelector('.ts-page');
    root.addEventListener('input', onInput);
    root.addEventListener('click', onClick);
    load();
    timer = setInterval(load, REFRESH_MS);
  }

  function destroy() {
    clearInterval(timer);
    timer = null;
    root = null;
    rows = [];
  }

  registerPage('timesync', { init, destroy });
})();
