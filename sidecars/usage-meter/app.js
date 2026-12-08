const MODEL_COLORS = ['#3b82f6', '#a855f7', '#10b981', '#f59e0b', '#ec4899', '#06b6d4', '#84cc16'];

const state = {
  view: 'tokens',
  range: '30d',
  includeSubagents: true,
  search: '',
  sort: 'date',
  data: null,
  quota: null,
  loading: false,
};

const el = {
  connectionPill: document.getElementById('connection-pill'),
  connectionText: document.getElementById('connection-text'),
  banner: document.getElementById('banner'),
  usageView: document.getElementById('usage-view'),
  limitsView: document.getElementById('limits-view'),
  kpiGrid: document.getElementById('kpi-grid'),
  chartTitle: document.getElementById('chart-title'),
  chartSubtitle: document.getElementById('chart-subtitle'),
  chartLegend: document.getElementById('chart-legend'),
  chartSvg: document.getElementById('usage-chart'),
  chartWrap: document.getElementById('chart-wrap'),
  tooltip: document.getElementById('chart-tooltip'),
  modelShareBar: document.getElementById('model-share-bar'),
  modelCountMeta: document.getElementById('model-count-meta'),
  modelsTbody: document.getElementById('models-tbody'),
  convsTbody: document.getElementById('conversations-tbody'),
  convSearch: document.getElementById('conv-search'),
  convSort: document.getElementById('conv-sort'),
  toggleSubagents: document.getElementById('toggle-subagents'),
  btnRefresh: document.getElementById('btn-refresh'),
  btnExport: document.getElementById('btn-export'),
  quotaGrid: document.getElementById('quota-grid'),
  quotaDesc: document.getElementById('quota-description'),
  quotaUpdated: document.getElementById('quota-updated'),
  drawerBackdrop: document.getElementById('drawer-backdrop'),
  drawer: document.getElementById('detail-drawer'),
  drawerTitle: document.getElementById('drawer-title'),
  drawerMeta: document.getElementById('drawer-meta'),
  drawerKpis: document.getElementById('drawer-kpis'),
  drawerTbody: document.getElementById('drawer-tbody'),
  drawerClose: document.getElementById('drawer-close'),
};

function fmtTokens(n) {
  const num = Number(n) || 0;
  if (num >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(2)}B`;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(2)}M`;
  if (num >= 10_000) return `${(num / 1_000).toFixed(1)}K`;
  return num.toLocaleString('en-US');
}

function fmtExact(n) {
  return (Number(n) || 0).toLocaleString('en-US');
}

function fmtCost(v) {
  const num = Number(v) || 0;
  if (num === 0) return '$0.00';
  if (num < 0.01) return `$${num.toFixed(4)}`;
  return `$${num.toFixed(2)}`;
}

function fmtRelativeDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return d.toLocaleDateString('en-US', { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function fmtResetTime(iso) {
  if (!iso) return '';
  const target = Date.parse(iso);
  if (!Number.isFinite(target)) return '';
  const diffMs = target - Date.now();
  if (diffMs <= 0) return 'Resetting…';
  const mins = Math.floor(diffMs / 60000);
  const hours = Math.floor(mins / 60);
  const days = Math.floor(hours / 24);
  if (days > 0) return `Resets in ${days}d ${hours % 24}h`;
  if (hours > 0) return `Resets in ${hours}h ${mins % 60}m`;
  return `Resets in ${mins}m`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function apiFetch(url, init) {
  const f = window.sidecar?.fetch ? window.sidecar.fetch.bind(window.sidecar) : fetch;
  return f(url, init);
}

async function loadUsage(forceRefresh = false) {
  state.loading = true;
  el.btnRefresh.classList.add('spinning');
  try {
    const res = await apiFetch('/api/usage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        range: state.range,
        refresh: Boolean(forceRefresh),
        includeSubagents: state.includeSubagents,
      }),
    });
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'Failed to load usage data');
    state.data = json;
    renderConnection(json.connection);
    renderAll();
  } catch (err) {
    showBanner(`Error loading usage data: ${err.message}`);
  } finally {
    state.loading = false;
    el.btnRefresh.classList.remove('spinning');
  }
}

async function loadQuota(forceRefresh = false) {
  try {
    const res = await apiFetch('/api/quota', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh: Boolean(forceRefresh) }),
    });
    const json = await res.json();
    state.quota = json;
    renderQuota();
  } catch (err) {
    state.quota = { ok: false, error: err.message };
    renderQuota();
  }
}

function showBanner(msg) {
  if (!msg) {
    el.banner.classList.add('hidden');
    el.banner.textContent = '';
    return;
  }
  el.banner.textContent = msg;
  el.banner.classList.remove('hidden');
}

function renderConnection(conn) {
  if (!conn) return;
  if (conn.live) {
    el.connectionPill.className = 'pill pill-live';
    el.connectionText.textContent = 'Live';
    showBanner('');
  } else {
    el.connectionPill.className = 'pill pill-cached';
    el.connectionText.textContent = 'Cached Mode';
    const synced = conn.lastSyncedAt ? ` (Last synced: ${fmtRelativeDate(conn.lastSyncedAt)})` : '';
    showBanner(
      `Antigravity language server is currently unreachable — showing locally cached data${synced}. ${conn.error ? `(${conn.error})` : ''}`
    );
  }
}

function renderAll() {
  const isLimits = state.view === 'limits';
  el.usageView.classList.toggle('hidden', isLimits);
  el.limitsView.classList.toggle('hidden', !isLimits);

  if (isLimits) {
    renderQuota();
    return;
  }

  if (!state.data) return;
  renderKpis();
  renderChart();
  renderModels();
  renderConversations();
}

function renderKpis() {
  const t = state.data.totals;

  if (state.view === 'cost') {
    const avgInputRate = t.inputTokens > 0 ? t.inputCost / (t.inputTokens / 1_000_000) : 1.25;
    const hypotheticalCacheAsInput = (t.cacheReadTokens / 1_000_000) * avgInputRate;
    const cacheSavings = Math.max(0, hypotheticalCacheAsInput - t.cacheCost);

    el.kpiGrid.innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label"><span>Estimated API Cost</span><span class="kpi-swatch" style="background:var(--c-cost)"></span></div>
        <div class="kpi-value">${fmtCost(t.estimatedCost)}</div>
        <div class="kpi-sub">${fmtExact(t.requests)} requests · ${fmtExact(t.conversations)} chats</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>Input Cost</span><span class="kpi-swatch" style="background:var(--c-input)"></span></div>
        <div class="kpi-value">${fmtCost(t.inputCost)}</div>
        <div class="kpi-sub">${fmtTokens(t.inputTokens)} uncached input tokens</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>Cache Cost</span><span class="kpi-swatch" style="background:var(--c-cache)"></span></div>
        <div class="kpi-value">${fmtCost(t.cacheCost)}</div>
        <div class="kpi-sub">Cache savings ~${fmtCost(cacheSavings)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label"><span>Output Cost</span><span class="kpi-swatch" style="background:var(--c-response)"></span></div>
        <div class="kpi-value">${fmtCost(t.outputCost)}</div>
        <div class="kpi-sub">${fmtTokens(t.outputTokens)} output tokens</div>
      </div>
    `;
    return;
  }

  el.kpiGrid.innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label"><span>Total Tokens</span><span class="kpi-swatch" style="background:#e4e4e7"></span></div>
      <div class="kpi-value" title="${fmtExact(t.totalTokens)}">${fmtTokens(t.totalTokens)}</div>
      <div class="kpi-sub">${fmtExact(t.requests)} model requests · ${fmtExact(t.conversations)} chats</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label"><span>Input (Uncached)</span><span class="kpi-swatch" style="background:var(--c-input)"></span></div>
      <div class="kpi-value" title="${fmtExact(t.inputTokens)}">${fmtTokens(t.inputTokens)}</div>
      <div class="kpi-sub">Total prompt: ${fmtTokens(t.totalPromptTokens)}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label"><span>Cached Tokens</span><span class="kpi-swatch" style="background:var(--c-cache)"></span></div>
      <div class="kpi-value" title="${fmtExact(t.cacheReadTokens)}">${fmtTokens(t.cacheReadTokens)}</div>
      <div class="kpi-sub">Cache hit rate: ${t.cacheHitRate.toFixed(1)}%</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label"><span>Output Tokens</span><span class="kpi-swatch" style="background:var(--c-thinking)"></span></div>
      <div class="kpi-value" title="${fmtExact(t.outputTokens)}">${fmtTokens(t.outputTokens)}</div>
      <div class="kpi-sub">Thinking ${fmtTokens(t.thinkingTokens)} · Response ${fmtTokens(t.responseTokens)}</div>
    </div>
  `;
}

function renderChart() {
  const { series, granularity } = state.data;
  const isCost = state.view === 'cost';

  el.chartTitle.textContent =
    (granularity === 'hour' ? 'Hourly ' : 'Daily ') + (isCost ? 'Estimated API Cost' : 'Token Usage');
  el.chartSubtitle.textContent = isCost
    ? 'Estimated API-equivalent spend ($) over time'
    : 'Input, Cached, Thinking, and Response token breakdown';

  el.chartLegend.innerHTML = isCost
    ? `<span class="legend-item"><span class="legend-dot" style="background:var(--c-cost)"></span>Est. Cost ($)</span>`
    : `
      <span class="legend-item"><span class="legend-dot" style="background:var(--c-input)"></span>Input</span>
      <span class="legend-item"><span class="legend-dot" style="background:var(--c-cache)"></span>Cached</span>
      <span class="legend-item"><span class="legend-dot" style="background:var(--c-thinking)"></span>Thinking</span>
      <span class="legend-item"><span class="legend-dot" style="background:var(--c-response)"></span>Response</span>
    `;

  const svg = el.chartSvg;
  const width = Math.max(600, el.chartWrap.clientWidth || 900);
  const height = 240;
  const pad = { top: 14, right: 12, bottom: 28, left: 56 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);

  const values = series.map((b) => (isCost ? b.cost : b.totalTokens));
  const maxVal = Math.max(...values, isCost ? 0.01 : 100);

  let html = '';

  for (let i = 0; i <= 4; i++) {
    const ratio = i / 4;
    const y = pad.top + plotH * (1 - ratio);
    const val = maxVal * ratio;
    const label = isCost ? fmtCost(val) : fmtTokens(val);
    html += `
      <line x1="${pad.left}" y1="${y}" x2="${width - pad.right}" y2="${y}" stroke="rgba(255,255,255,0.06)" stroke-dasharray="${i === 0 ? '' : '3 3'}" />
      <text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" fill="#71717a" font-size="11" font-family="ui-monospace, monospace">${label}</text>
    `;
  }

  const n = series.length || 1;
  const slotW = plotW / n;
  const barW = Math.max(3, Math.min(28, slotW * 0.68));
  const labelStride = Math.max(1, Math.ceil(n / 10));

  series.forEach((b, idx) => {
    const cx = pad.left + idx * slotW + slotW / 2;
    const x = cx - barW / 2;

    html += `<g class="chart-bar-group" data-idx="${idx}">`;
    html += `<rect class="bar-hit" x="${pad.left + idx * slotW}" y="${pad.top}" width="${slotW}" height="${plotH}" fill="transparent" />`;

    if (isCost) {
      const h = (b.cost / maxVal) * plotH;
      if (h > 0) {
        html += `<rect x="${x}" y="${pad.top + plotH - h}" width="${barW}" height="${Math.max(2, h)}" rx="2.5" fill="var(--c-cost)" opacity="0.9" />`;
      }
    } else {
      const segments = [
        { val: b.inputTokens, color: 'var(--c-input)' },
        { val: b.cacheReadTokens, color: 'var(--c-cache)' },
        { val: b.thinkingTokens, color: 'var(--c-thinking)' },
        { val: b.responseTokens, color: 'var(--c-response)' },
      ];
      let curY = pad.top + plotH;
      for (const seg of segments) {
        if (!seg.val) continue;
        const h = (seg.val / maxVal) * plotH;
        curY -= h;
        html += `<rect x="${x}" y="${curY}" width="${barW}" height="${Math.max(1, h)}" fill="${seg.color}" opacity="0.92" />`;
      }
    }

    if (idx % labelStride === 0 || idx === n - 1) {
      html += `<text x="${cx}" y="${height - 8}" text-anchor="middle" fill="#71717a" font-size="10.5">${escapeHtml(b.label)}</text>`;
    }

    html += `</g>`;
  });

  svg.innerHTML = html;

  svg.querySelectorAll('.chart-bar-group').forEach((g) => {
    g.addEventListener('mouseenter', (ev) => {
      const idx = Number(g.dataset.idx);
      const b = series[idx];
      if (!b) return;
      el.tooltip.innerHTML = `
        <div class="tooltip-title">${escapeHtml(b.label)} · ${b.requests} req</div>
        <div class="tooltip-row"><span>Input</span><strong>${fmtExact(b.inputTokens)}</strong></div>
        <div class="tooltip-row"><span>Cached</span><strong>${fmtExact(b.cacheReadTokens)}</strong></div>
        <div class="tooltip-row"><span>Thinking</span><strong>${fmtExact(b.thinkingTokens)}</strong></div>
        <div class="tooltip-row"><span>Response</span><strong>${fmtExact(b.responseTokens)}</strong></div>
        <div class="tooltip-row" style="margin-top:4px;padding-top:4px;border-top:1px solid rgba(255,255,255,0.08)">
          <span>Total</span><strong>${fmtTokens(b.totalTokens)} (${fmtCost(b.cost)})</strong>
        </div>
      `;
      el.tooltip.classList.remove('hidden');
      positionTooltip(ev);
    });
    g.addEventListener('mousemove', positionTooltip);
    g.addEventListener('mouseleave', () => el.tooltip.classList.add('hidden'));
  });
}

function positionTooltip(ev) {
  const rect = el.chartWrap.getBoundingClientRect();
  const x = ev.clientX - rect.left;
  const y = ev.clientY - rect.top;
  const tipW = el.tooltip.offsetWidth || 200;
  const left = x + 16 + tipW > rect.width ? Math.max(8, x - tipW - 16) : x + 16;
  const top = Math.max(8, Math.min(rect.height - 140, y - 20));
  el.tooltip.style.left = `${left}px`;
  el.tooltip.style.top = `${top}px`;
}

function renderModels() {
  const models = state.data.models || [];
  el.modelCountMeta.textContent = `${models.length} ${models.length === 1 ? 'model' : 'models'}`;

  if (!models.length) {
    el.modelShareBar.innerHTML = '';
    el.modelsTbody.innerHTML = `<tr><td colspan="9" class="empty-state">No model usage recorded in this timeframe.</td></tr>`;
    return;
  }

  el.modelShareBar.innerHTML = models
    .map((m, i) => {
      const color = MODEL_COLORS[i % MODEL_COLORS.length];
      return `<div class="share-segment" style="width:${Math.max(1, m.sharePercent)}%;background:${color}" title="${escapeHtml(m.model)} (${m.sharePercent}%)"></div>`;
    })
    .join('');

  el.modelsTbody.innerHTML = models
    .map((m, i) => {
      const color = MODEL_COLORS[i % MODEL_COLORS.length];
      return `
        <tr>
          <td>
            <div class="model-cell">
              <span class="kpi-swatch" style="background:${color}"></span>
              <div>
                <div class="cell-primary">${escapeHtml(m.model)}</div>
                <div style="font-size:11px;color:var(--text-muted)">${m.sharePercent.toFixed(1)}% share · ${escapeHtml(m.pricingTier)}</div>
              </div>
            </div>
          </td>
          <td class="num">${fmtExact(m.requests)}</td>
          <td class="num">${fmtTokens(m.inputTokens)}</td>
          <td class="num">${fmtTokens(m.cacheReadTokens)}</td>
          <td class="num"><span class="badge badge-green">${m.cacheHitRate.toFixed(1)}%</span></td>
          <td class="num">${fmtTokens(m.outputTokens)} <span style="color:var(--text-muted)">(${fmtTokens(m.thinkingTokens)})</span></td>
          <td class="num cell-primary">${fmtTokens(m.totalTokens)}</td>
          <td class="num">${m.avgTtftSec != null ? `${m.avgTtftSec.toFixed(2)}s` : '—'}</td>
          <td class="num cell-primary">${fmtCost(m.estimatedCost)}</td>
        </tr>
      `;
    })
    .join('');
}

function renderConversations() {
  let list = [...(state.data.conversations || [])];
  const q = state.search.trim().toLowerCase();

  if (q) {
    list = list.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        c.models.some((m) => m.toLowerCase().includes(q))
    );
  }

  list.sort((a, b) => {
    switch (state.sort) {
      case 'tokens':
        return b.totalTokens - a.totalTokens;
      case 'cost':
        return b.estimatedCost - a.estimatedCost;
      case 'requests':
        return b.requests - a.requests;
      case 'date':
      default:
        return Date.parse(b.lastModifiedTime || 0) - Date.parse(a.lastModifiedTime || 0);
    }
  });

  if (!list.length) {
    el.convsTbody.innerHTML = `<tr><td colspan="9" class="empty-state">No matching conversations found.</td></tr>`;
    return;
  }

  el.convsTbody.innerHTML = list
    .map(
      (c) => `
      <tr data-conv-id="${escapeHtml(c.id)}">
        <td>
          <div class="conv-title-wrap">
            <span class="conv-title" title="${escapeHtml(c.title)}">${escapeHtml(c.title)}</span>
            ${c.isSubagent ? '<span class="badge badge-purple">Subagent</span>' : ''}
          </div>
        </td>
        <td>${c.models.map((m) => `<span class="badge">${escapeHtml(m)}</span>`).join(' ')}</td>
        <td class="num">${fmtExact(c.requests)}</td>
        <td class="num">${fmtTokens(c.inputTokens)}</td>
        <td class="num">${fmtTokens(c.cacheReadTokens)}</td>
        <td class="num">${fmtTokens(c.outputTokens)}</td>
        <td class="num cell-primary">${fmtTokens(c.totalTokens)}</td>
        <td class="num cell-primary">${fmtCost(c.estimatedCost)}</td>
        <td class="num">${fmtRelativeDate(c.lastModifiedTime)}</td>
      </tr>
    `
    )
    .join('');

  el.convsTbody.querySelectorAll('tr[data-conv-id]').forEach((tr) => {
    tr.addEventListener('click', () => {
      const conv = state.data.conversations.find((c) => c.id === tr.dataset.convId);
      if (conv) openDrawer(conv);
    });
  });
}

function renderQuota() {
  const q = state.quota;
  if (!q) {
    el.quotaGrid.innerHTML = `<div class="empty-state">Loading quota limits…</div>`;
    return;
  }
  if (!q.quota || !q.quota.groups?.length) {
    el.quotaGrid.innerHTML = `<div class="empty-state">${escapeHtml(q.error || 'Unable to fetch quota limits. Make sure Antigravity is running.')}</div>`;
    return;
  }

  el.quotaDesc.textContent = q.quota.description || 'Antigravity usage limits';
  el.quotaUpdated.textContent = `Updated: ${fmtRelativeDate(q.quota.fetchedAt)}`;

  el.quotaGrid.innerHTML = q.quota.groups
    .map((group) => {
      const bucketsHtml = group.buckets
        .map((b) => {
          const cls = b.remainingPercent <= 15 ? 'danger' : b.remainingPercent <= 35 ? 'warn' : '';
          return `
            <div class="quota-bucket">
              <div class="quota-bucket-head">
                <span>${escapeHtml(b.name)} ${b.window ? `(${escapeHtml(b.window)})` : ''}</span>
                <strong>${b.remainingPercent.toFixed(1)}% left</strong>
              </div>
              <div class="quota-bar-track">
                <div class="quota-bar-fill ${cls}" style="width:${b.remainingPercent}%"></div>
              </div>
              <div class="quota-reset">${escapeHtml(fmtResetTime(b.resetTime))}</div>
            </div>
          `;
        })
        .join('');

      return `
        <div class="quota-group">
          <div>
            <h3>${escapeHtml(group.name)}</h3>
            ${group.description ? `<p class="card-subtitle">${escapeHtml(group.description)}</p>` : ''}
          </div>
          ${bucketsHtml}
        </div>
      `;
    })
    .join('');
}

function openDrawer(conv) {
  el.drawerTitle.textContent = conv.title;
  const ctxText =
    conv.maxContextUsed && conv.contextLimit
      ? ` · Peak context: ${fmtTokens(conv.maxContextUsed)} / ${fmtTokens(conv.contextLimit)}`
      : '';
  el.drawerMeta.textContent = `${conv.id} · ${conv.requests} requests${ctxText}`;

  el.drawerKpis.innerHTML = `
    <div class="drawer-kpi"><span>Total Tokens</span><strong>${fmtTokens(conv.totalTokens)}</strong></div>
    <div class="drawer-kpi"><span>Input</span><strong>${fmtTokens(conv.inputTokens)}</strong></div>
    <div class="drawer-kpi"><span>Cached (${conv.cacheHitRate.toFixed(1)}%)</span><strong>${fmtTokens(conv.cacheReadTokens)}</strong></div>
    <div class="drawer-kpi"><span>Est. Cost</span><strong>${fmtCost(conv.estimatedCost)}</strong></div>
  `;

  el.drawerTbody.innerHTML = (conv.generations || [])
    .map(
      (g, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td><span class="badge">${escapeHtml(g.model)}</span></td>
        <td class="num">${fmtExact(g.inputTokens)}</td>
        <td class="num">${fmtExact(g.cacheReadTokens)}</td>
        <td class="num">${fmtExact(g.outputTokens)}</td>
        <td class="num">${fmtExact(g.thinkingTokens)}</td>
        <td class="num">${fmtCost(g.cost)}</td>
      </tr>
    `
    )
    .join('');

  el.drawerBackdrop.classList.remove('hidden');
  el.drawer.classList.remove('hidden');
}

function closeDrawer() {
  el.drawerBackdrop.classList.add('hidden');
  el.drawer.classList.add('hidden');
}

function setView(view) {
  state.view = view;
  document.querySelectorAll('[data-view]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === view);
  });
  if (view === 'limits' && !state.quota) loadQuota();
  renderAll();
}

function setRange(range) {
  state.range = range;
  document.querySelectorAll('[data-range]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.range === range);
  });
  loadUsage(false);
}

document.querySelectorAll('[data-view]').forEach((btn) => {
  btn.addEventListener('click', () => setView(btn.dataset.view));
});

document.querySelectorAll('[data-range]').forEach((btn) => {
  btn.addEventListener('click', () => setRange(btn.dataset.range));
});

el.toggleSubagents.addEventListener('change', () => {
  state.includeSubagents = el.toggleSubagents.checked;
  loadUsage(false);
});

el.btnRefresh.addEventListener('click', () => {
  loadUsage(true);
  if (state.view === 'limits') loadQuota(true);
});

el.btnExport.addEventListener('click', () => {
  if (!state.data?.conversations) return;
  const header = [
    'id',
    'title',
    'lastModifiedTime',
    'models',
    'requests',
    'inputTokens',
    'cacheReadTokens',
    'outputTokens',
    'thinkingTokens',
    'responseTokens',
    'totalTokens',
    'estimatedCostUSD',
  ];
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = state.data.conversations.map((c) =>
    [
      c.id,
      c.title,
      c.lastModifiedTime,
      c.models.join(' | '),
      c.requests,
      c.inputTokens,
      c.cacheReadTokens,
      c.outputTokens,
      c.thinkingTokens,
      c.responseTokens,
      c.totalTokens,
      c.estimatedCost.toFixed(6),
    ]
      .map(esc)
      .join(',')
  );
  const blob = new Blob(['\uFEFF' + [header.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `antigravity-usage-${state.range}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

el.convSearch.addEventListener('input', () => {
  state.search = el.convSearch.value;
  renderConversations();
});

el.convSort.addEventListener('change', () => {
  state.sort = el.convSort.value;
  renderConversations();
});

el.drawerClose.addEventListener('click', closeDrawer);
el.drawerBackdrop.addEventListener('click', closeDrawer);

window.addEventListener('keydown', (e) => {
  if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) {
    if (e.key === 'Escape') e.target.blur();
    return;
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return;

  const k = e.key.toLowerCase();
  if (k === 't') setView('tokens');
  else if (k === 'c') setView('cost');
  else if (k === 'l') setView('limits');
  else if (k === '1') setRange('24h');
  else if (k === '2') setRange('7d');
  else if (k === '3') setRange('30d');
  else if (k === '4') setRange('90d');
  else if (k === '5') setRange('all');
  else if (k === 'r') {
    loadUsage(true);
    if (state.view === 'limits') loadQuota(true);
  } else if (k === 'escape') {
    closeDrawer();
  }
});

window.addEventListener('resize', () => {
  if (state.data && state.view !== 'limits') renderChart();
});

loadUsage(true);
loadQuota(false);
setInterval(() => {
  if (!document.hidden) {
    loadUsage(false);
    if (state.view === 'limits') loadQuota(false);
  }
}, 20000);
