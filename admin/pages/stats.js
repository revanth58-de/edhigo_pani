import { api, escapeHtml } from '../api.js';

let chartDays = 7;
let chartMetric = 'both'; // 'both' | 'jobs' | 'revenue'
let lastActivityData = [];

export async function loadStats(isSilent = false) {
  const el = document.getElementById('page-stats');

  if (!isSilent || !document.getElementById('chartArea')) {
    el.innerHTML = `
      <!-- Top Action Strip -->
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;flex-wrap:wrap;gap:10px">
        <div style="display:flex;align-items:center;gap:10px;font-size:12.5px;color:var(--text-muted)">
          <span class="badge badge-green">● Live Telemetry</span>
          <span id="stats-cached-at">Syncing...</span>
        </div>
        <button class="btn btn-outline btn-xs" id="forceInvalidateBtn">⚡ Force Live Sync</button>
      </div>

      <!-- KPI Row (Clickable to jump straight to module) -->
      <div class="stats-grid">
        ${kpi('💼', '...', 'Active Jobs', '...', true, 'kpi-open-jobs', "window._navigateToPage('jobs', { status: 'open' })")}
        ${kpi('👷', '...', 'Registered Workers', '...', true, 'kpi-total-workers', "window._navigateToPage('users', { role: 'worker' })")}
        ${kpi('₹', '...', 'Gross Revenue', '...', true, 'kpi-total-revenue', "window._navigateToPage('payments')")}
        ${kpi('👥', '...', 'Total Users', '...', true, 'kpi-total-users', "window._navigateToPage('users')")}
      </div>

      <!-- Job Pipeline Distribution Bar -->
      <div class="card" style="margin-bottom:22px;padding:18px 22px">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px">
          <div>
            <span style="font-size:14px;font-weight:800;color:#fff">Job Lifecycle Pipeline</span>
            <span style="font-size:12px;color:var(--text-muted);margin-left:8px" id="pipelineTotalLabel">Loading...</span>
          </div>
          <div id="pipelineLegend" style="display:flex;gap:12px;flex-wrap:wrap;font-size:12px"></div>
        </div>
        <div class="dist-bar" id="pipelineBar"></div>
      </div>

      <!-- Charts + Live Jobs -->
      <div class="dash-grid">
        <div class="card">
          <div class="card-header">
            <div>
              <div class="card-title">Platform Activity Trend</div>
              <div style="display:flex;gap:12px;font-size:12px;margin-top:4px;color:var(--text-muted)">
                <span style="display:flex;align-items:center;gap:6px"><span style="width:8px;height:8px;border-radius:2px;background:var(--primary)"></span> Jobs Posted</span>
                <span style="display:flex;align-items:center;gap:6px"><span style="width:8px;height:8px;border-radius:2px;background:var(--accent)"></span> Wage Volume (₹)</span>
              </div>
            </div>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
              <div class="pill-tabs" style="margin:0;padding:3px">
                <button class="pill-tab active" data-days="7" style="padding:5px 10px;font-size:11.5px">7D</button>
                <button class="pill-tab" data-days="14" style="padding:5px 10px;font-size:11.5px">14D</button>
              </div>
              <select class="filter-select" id="chartMetricSelect" style="padding:6px 10px;font-size:12px">
                <option value="both">Jobs + Revenue</option>
                <option value="jobs">Jobs Only</option>
                <option value="revenue">Revenue Only</option>
              </select>
            </div>
          </div>
          <div class="card-body">
            <div id="chartArea">
              <div style="display:flex;align-items:center;justify-content:center;height:180px;color:var(--text-dim);font-size:12px">Loading chart...</div>
            </div>
            <div id="chartLabelsRow" style="display:flex;gap:4px;margin-top:8px"></div>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <div class="card-title">Active Jobs Queue</div>
              <div class="card-sub">Click any job to inspect full lifecycle</div>
            </div>
            <button class="btn btn-outline btn-xs" onclick="window._navigateToPage('jobs')">View All →</button>
          </div>
          <div class="live-jobs-list" id="liveJobsList">
            <div class="table-loading"><div class="spinner"></div></div>
          </div>
        </div>
      </div>

      <!-- Live Agricultural Geospatial Map -->
      <div class="card" style="margin-bottom:22px">
        <div class="card-header">
          <div>
            <div class="card-title" style="display:flex;align-items:center;gap:8px">
              <span>🗺️</span> Live Geospatial Field Map
            </div>
            <div class="card-sub" id="mapGpsStatus">Real-time GPS positions of active jobs, workers &amp; machinery</div>
          </div>
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap" id="mapFilters">
            <button class="btn btn-xs btn-primary map-filter-btn" data-filter="all" onclick="window._filterAdminMap('all', this)">All</button>
            <button class="btn btn-xs btn-outline map-filter-btn" data-filter="jobs" onclick="window._filterAdminMap('jobs', this)">🌾 Jobs</button>
            <button class="btn btn-xs btn-outline map-filter-btn" data-filter="workers" onclick="window._filterAdminMap('workers', this)">👷 Workers</button>
            <button class="btn btn-xs btn-outline map-filter-btn" data-filter="machinery" onclick="window._filterAdminMap('machinery', this)">🚜 Machinery</button>
            <button class="btn btn-xs btn-outline" onclick="window._fitAdminMap()">⌖ Fit</button>
          </div>
        </div>
        <div class="card-body" style="padding:0;position:relative;border-radius:0 0 18px 18px;overflow:hidden">
          <div id="adminGeoMap" style="height:370px;width:100%;background:var(--surface-solid);z-index:1;"></div>
          <div id="mapLegend" style="position:absolute;bottom:12px;right:12px;background:rgba(7,17,13,0.9);backdrop-filter:blur(6px);padding:7px 14px;border-radius:10px;border:1px solid var(--glass-border-strong);font-size:11.5px;font-weight:700;display:flex;gap:14px;z-index:400;color:#f1f5f9">
            <span style="display:flex;align-items:center;gap:5px"><span style="width:9px;height:9px;border-radius:50%;background:#10b981;display:inline-block"></span> Jobs</span>
            <span style="display:flex;align-items:center;gap:5px"><span style="width:9px;height:9px;border-radius:50%;background:#3b82f6;display:inline-block"></span> Workers</span>
            <span style="display:flex;align-items:center;gap:5px"><span style="width:9px;height:9px;border-radius:50%;background:#f59e0b;display:inline-block"></span> Machinery</span>
          </div>
        </div>
      </div>

      <!-- Role breakdown (Clickable) -->
      <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(210px, 1fr));gap:16px;margin-bottom:22px">
        ${miniCard('🌾', 'rgba(16,185,129,0.14)', 'Farmers', '...', 'mini-farmers', "window._navigateToPage('users', { role: 'farmer' })")}
        ${miniCard('👷', 'rgba(56,189,248,0.14)', 'Workers', '...', 'mini-workers', "window._navigateToPage('users', { role: 'worker' })")}
        ${miniCard('👑', 'rgba(139,92,246,0.16)', 'Group Leaders', '...', 'mini-leaders', "window._navigateToPage('users', { role: 'leader' })")}
        ${miniCard('🚜', 'rgba(245,158,11,0.14)', 'Machinery Owners', '...', 'mini-machinery', "window._navigateToPage('users', { role: 'machinery' })")}
      </div>

      <!-- Recent Registrations -->
      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">Recent Registrations</div>
            <div class="card-sub">Latest users who joined DINASARI</div>
          </div>
          <button class="btn btn-outline btn-xs" onclick="window._navigateToPage('users')">Review All →</button>
        </div>
        <div class="table-scroll">
          <table>
            <thead><tr>
              <th>User</th><th>Role</th><th>Village</th><th>Rating</th><th>Joined</th><th>Action</th>
            </tr></thead>
            <tbody id="recentUsersBody"><tr><td colspan="6" class="table-loading"><div class="spinner"></div></td></tr></tbody>
          </table>
        </div>
      </div>
    `;

    el.querySelector('#forceInvalidateBtn')?.addEventListener('click', async () => {
      try {
        await api.invalidateStats();
        window.showToast('Stats cache refreshed from live DB');
        loadStats(true);
      } catch (e) { window.showToast(e.message, 'error'); }
    });

    el.querySelectorAll('[data-days]').forEach(btn => {
      btn.addEventListener('click', () => {
        el.querySelectorAll('[data-days]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        chartDays = parseInt(btn.dataset.days, 10);
        drawChart();
      });
    });

    el.querySelector('#chartMetricSelect')?.addEventListener('change', (e) => {
      chartMetric = e.target.value;
      renderChartFromCache();
    });
  }

  const statsPromise = api.getStats().then(data => {
    const u = data.users, j = data.jobs, p = data.payments, g = data.growth || {};
    const farmers = u.byRole?.farmer || 0;
    const workers = u.byRole?.worker || 0;
    const leaders = u.byRole?.leader || 0;
    const machOwners = u.byRole?.machinery || 0;
    const openJobs = j.openJobs || 0;
    const revenue  = p.revenue || 0;

    const fmtPct = (v) => v === null ? 'New' : (v >= 0 ? `+${v}%` : `${v}%`);
    const updateKpi = (idVal, idChange, value, change, up) => {
      const valEl = document.getElementById(idVal);
      const chgEl = document.getElementById(idChange);
      if (valEl) valEl.textContent = value;
      if (chgEl) {
        chgEl.textContent = `${up ? '↑' : '↓'} ${change}`;
        chgEl.className = `stat-change ${up ? 'up' : 'down'}`;
      }
    };

    updateKpi('kpi-open-jobs', 'kpi-open-jobs-change', openJobs, fmtPct(g.jobs?.pctChange ?? null), (g.jobs?.pctChange ?? 0) >= 0);
    updateKpi('kpi-total-workers', 'kpi-total-workers-change', workers, fmtPct(g.users?.pctChange ?? null), (g.users?.pctChange ?? 0) >= 0);
    updateKpi('kpi-total-revenue', 'kpi-total-revenue-change', '₹' + revenue.toLocaleString('en-IN'), fmtPct(g.revenue?.pctChange ?? null), (g.revenue?.pctChange ?? 0) >= 0);
    updateKpi('kpi-total-users', 'kpi-total-users-change', u.total, fmtPct(g.users?.pctChange ?? null), (g.users?.pctChange ?? 0) >= 0);

    const statsCached = document.getElementById('stats-cached-at');
    if (statsCached) {
      statsCached.textContent = data._cachedAt ? `Updated ${new Date(data._cachedAt).toLocaleTimeString()}` : '';
    }

    const setTxt = (id, v) => { const n = document.getElementById(id); if (n) n.textContent = v; };
    setTxt('mini-farmers', farmers);
    setTxt('mini-workers', workers);
    setTxt('mini-leaders', leaders);
    setTxt('mini-machinery', machOwners);

    renderPipeline(j.byStatus || {}, j.total || 0);
    loadLiveJobs();
  }).catch(e => {
    if (!isSilent) {
      el.innerHTML = `<div class="table-empty">❌ Failed to load dashboard: ${escapeHtml(e.message)}</div>`;
    }
  });

  await Promise.all([statsPromise, loadRecentUsers(), drawChart(), initAdminMap()]);
}

function renderPipeline(byStatus, total) {
  const bar = document.getElementById('pipelineBar');
  const legend = document.getElementById('pipelineLegend');
  const label = document.getElementById('pipelineTotalLabel');
  if (!bar || !legend) return;

  if (label) label.textContent = `${total} total jobs`;

  const stages = [
    { key: 'pending',     name: 'Pending',     color: '#38bdf8' },
    { key: 'accepted',    name: 'Accepted',    color: '#f59e0b' },
    { key: 'in_progress', name: 'In Progress', color: '#8b5cf6' },
    { key: 'completed',   name: 'Completed',   color: '#10b981' },
    { key: 'cancelled',   name: 'Cancelled',   color: '#ef4444' },
  ];

  const denom = total || 1;
  bar.innerHTML = stages.map(s => {
    const cnt = byStatus[s.key] || 0;
    const pct = Math.round((cnt / denom) * 100);
    if (cnt === 0) return '';
    return `<div class="dist-seg" style="width:${Math.max(pct, 2)}%;background:${s.color}" title="${s.name}: ${cnt} (${pct}%)" onclick="window._navigateToPage('jobs', { status: '${s.key}' })"></div>`;
  }).join('') || `<div style="width:100%;background:rgba(255,255,255,0.06)"></div>`;

  legend.innerHTML = stages.map(s => {
    const cnt = byStatus[s.key] || 0;
    return `<span style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;color:var(--text-muted)" onclick="window._navigateToPage('jobs', { status: '${s.key}' })">
      <span style="width:8px;height:8px;border-radius:50%;background:${s.color}"></span>
      ${s.name}: <strong style="color:#fff">${cnt}</strong>
    </span>`;
  }).join('');
}

function kpi(icon, value, label, change, up, idPrefix = '', onClick = '') {
  const valAttr = idPrefix ? ` id="${idPrefix}"` : '';
  const chgAttr = idPrefix ? ` id="${idPrefix}-change"` : '';
  return `
    <div class="stat-card ${onClick ? 'clickable' : ''}" ${onClick ? `onclick="${onClick}"` : ''}>
      <div class="stat-card-header">
        <div class="stat-icon">${icon}</div>
        <div class="stat-change ${up ? 'up' : 'down'}"${chgAttr}>${up ? '↑' : '↓'} ${change}</div>
      </div>
      <div class="stat-value"${valAttr}>${value}</div>
      <div class="stat-label">${label}</div>
    </div>`;
}

function miniCard(icon, bg, label, value, id = '', onClick = '') {
  const valAttr = id ? ` id="${id}"` : '';
  return `
    <div class="stat-card ${onClick ? 'clickable' : ''}" style="padding:16px 18px;flex-direction:row;align-items:center;gap:14px" ${onClick ? `onclick="${onClick}"` : ''}>
      <div class="stat-icon" style="background:${bg};font-size:20px">${icon}</div>
      <div>
        <div style="font-size:22px;font-weight:800;color:#fff"${valAttr}>${value}</div>
        <div style="font-size:12px;color:var(--text-muted);font-weight:600">${label}</div>
      </div>
    </div>`;
}

function generateSvgHtml(activity) {
  const maxJobs = Math.max(...activity.map(d => d.jobs), 1);
  const maxRevenue = Math.max(...activity.map(d => d.revenue), 1);

  const width = 700;
  const height = 180;
  const paddingBottom = 16;
  const paddingTop = 18;
  const chartHeight = height - paddingTop - paddingBottom;
  const stepX = width / Math.max(activity.length, 1);

  let bars = '';
  const linePoints = [];
  let dots = '';

  activity.forEach((d, i) => {
    const x = i * stepX + stepX / 2;
    const jobsH = (d.jobs / maxJobs) * chartHeight;
    const jobsY = height - paddingBottom - jobsH;
    const revH = (d.revenue / maxRevenue) * chartHeight;
    const revY = height - paddingBottom - revH;
    linePoints.push({ x, y: revY });

    const dataAttrs = `data-label="${escapeHtml(d.label)}" data-jobs="${d.jobs}" data-rev="${d.revenue}"`;

    if (chartMetric === 'both' || chartMetric === 'jobs') {
      const barW = Math.min(26, stepX * 0.48);
      bars += `
        <rect ${dataAttrs}
          x="${x - barW / 2}" y="${jobsY}" width="${barW}" height="${Math.max(jobsH, 4)}" rx="5"
          fill="url(#jobsGradient)" class="chart-hover-target" style="cursor:pointer;transition:opacity 0.2s"
        />`;
    }

    if (chartMetric === 'both' || chartMetric === 'revenue') {
      dots += `
        <circle ${dataAttrs}
          cx="${x}" cy="${revY}" r="5.5" fill="var(--accent)" stroke="#07110d" stroke-width="2"
          class="chart-hover-target" style="cursor:pointer"
        />`;
    }
  });

  let linePath = '';
  let areaPath = '';
  if ((chartMetric === 'both' || chartMetric === 'revenue') && linePoints.length > 0) {
    linePath = `M ${linePoints[0].x} ${linePoints[0].y}`;
    for (let i = 1; i < linePoints.length; i++) linePath += ` L ${linePoints[i].x} ${linePoints[i].y}`;
    areaPath = `M ${linePoints[0].x} ${height - paddingBottom}`;
    for (let i = 0; i < linePoints.length; i++) areaPath += ` L ${linePoints[i].x} ${linePoints[i].y}`;
    areaPath += ` L ${linePoints[linePoints.length - 1].x} ${height - paddingBottom} Z`;
  }

  return `
    <div class="chart-tooltip" id="chartTooltip"></div>
    <svg width="100%" height="180" viewBox="0 0 700 180" preserveAspectRatio="none" style="overflow: visible;">
      <defs>
        <linearGradient id="jobsGradient" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="var(--primary)" />
          <stop offset="100%" stop-color="var(--primary)" stop-opacity="0.18" />
        </linearGradient>
        <linearGradient id="areaGradient" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="var(--accent)" stop-opacity="0.22" />
          <stop offset="100%" stop-color="var(--accent)" stop-opacity="0" />
        </linearGradient>
      </defs>
      <line x1="12" y1="${height - paddingBottom}" x2="688" y2="${height - paddingBottom}" stroke="var(--glass-border)" stroke-width="1.5" />
      <line x1="12" y1="${height - paddingBottom - chartHeight / 2}" x2="688" y2="${height - paddingBottom - chartHeight / 2}" stroke="var(--glass-border)" stroke-width="1" stroke-dasharray="4" />
      <line x1="12" y1="${paddingTop}" x2="688" y2="${paddingTop}" stroke="var(--glass-border)" stroke-width="1" stroke-dasharray="4" />
      ${bars}
      ${areaPath ? `<path d="${areaPath}" fill="url(#areaGradient)" />` : ''}
      ${linePath ? `<path d="${linePath}" fill="none" stroke="var(--accent)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />` : ''}
      ${dots}
    </svg>
  `;
}

function renderChartFromCache() {
  const area = document.getElementById('chartArea');
  const labelsRow = document.getElementById('chartLabelsRow');
  if (!area || !lastActivityData.length) return;
  area.innerHTML = generateSvgHtml(lastActivityData);
  if (labelsRow) {
    labelsRow.innerHTML = lastActivityData.map(d =>
      `<div style="flex:1;text-align:center;font-size:11px;color:${d.isToday ? 'var(--primary-dark)' : 'var(--text-muted)'};font-weight:${d.isToday ? '800' : '600'}">${escapeHtml(d.label)}</div>`
    ).join('');
  }

  const tooltip = document.getElementById('chartTooltip');
  area.querySelectorAll('.chart-hover-target').forEach(el => {
    el.addEventListener('mouseenter', (e) => {
      if (!tooltip) return;
      const lbl = el.getAttribute('data-label');
      const jobs = el.getAttribute('data-jobs');
      const rev = Number(el.getAttribute('data-rev') || 0).toLocaleString('en-IN');
      tooltip.innerHTML = `<strong>${lbl}</strong> · ${jobs} job(s) · <span style="color:var(--accent)">₹${rev}</span>`;
      tooltip.style.display = 'block';
    });
    el.addEventListener('mousemove', (e) => {
      if (!tooltip) return;
      const rect = area.getBoundingClientRect();
      tooltip.style.left = `${Math.min(e.clientX - rect.left + 12, rect.width - 170)}px`;
      tooltip.style.top = `${Math.max(e.clientY - rect.top - 38, 4)}px`;
    });
    el.addEventListener('mouseleave', () => {
      if (tooltip) tooltip.style.display = 'none';
    });
  });
}

window._retryActivityChart = () => drawChart();
async function drawChart() {
  const area = document.getElementById('chartArea');
  if (!area) return;
  area.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:180px;color:var(--text-dim);font-size:12px">Loading chart...</div>';
  try {
    const { activity } = await api.getActivity(chartDays);
    lastActivityData = activity || [];
    renderChartFromCache();
  } catch (err) {
    area.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:180px;gap:10px;color:var(--text-dim);font-size:12px">
      <span>⚠️ Could not load live activity chart (${escapeHtml(err?.message || 'Network error')})</span>
      <button class="btn btn-outline btn-xs" onclick="window._retryActivityChart()">↻ Retry</button>
    </div>`;
  }
}

async function loadLiveJobs() {
  try {
    const data = await api.getJobs('?status=open&limit=6');
    const jobs = data.jobs || [];
    const icons = ['🌾','💧','🌿','🚜','🌽'];
    document.getElementById('liveJobsList').innerHTML = jobs.length
      ? jobs.map((j, i) => `
          <div class="live-job-item" onclick="window._inspectJob('${j.id}')">
            <div class="live-job-icon">${icons[i % icons.length]}</div>
            <div class="live-job-info">
              <div class="live-job-title">${escapeHtml(j.workType)} · ₹${j.payPerDay}/day</div>
              <div class="live-job-sub">${escapeHtml(j.farmer?.village || '—')} • ${j.workersNeeded} worker(s)</div>
            </div>
            <span class="live-job-badge ${j.status === 'pending' ? 'active' : 'filled'}">${escapeHtml(j.status)}</span>
          </div>`).join('')
      : '<div class="table-empty" style="padding:28px">No active jobs right now</div>';
  } catch {}
}

async function loadRecentUsers() {
  try {
    const data = await api.getUsers('?limit=6');
    const users = data.users || [];
    const roleBadge = r => r === 'farmer' ? 'badge-blue' : r === 'leader' ? 'badge-purple' : 'badge-yellow';
    document.getElementById('recentUsersBody').innerHTML = users.map(u => `
      <tr>
        <td>
          <div class="user-cell">
            <div class="avatar" style="background:${avatarColor(u.name || '')}">${initials(u.name || '')}</div>
            <div>
              <div class="user-cell-name" style="cursor:pointer;text-decoration:underline" onclick="window._inspectUser('${u.id}')">${escapeHtml(u.name) || '—'}</div>
              <div class="user-cell-id">${escapeHtml(u.phone)}</div>
            </div>
          </div>
        </td>
        <td><span class="badge ${roleBadge(u.role)}">${escapeHtml(u.role || '—')}</span></td>
        <td>${escapeHtml(u.village) || '—'}</td>
        <td>${u.ratingAvg ? '★ ' + Number(u.ratingAvg).toFixed(1) : '—'}</td>
        <td style="color:var(--text-muted);font-size:12.5px">${new Date(u.createdAt).toLocaleDateString()}</td>
        <td><button class="verif-action" onclick="window._editUser('${u.id}')">Review</button></td>
      </tr>`).join('') || `<tr><td colspan="6" class="table-empty">No recent registrations.</td></tr>`;
  } catch {}
}

export function initials(name = '') {
  const parts = name.trim().split(' ').filter(Boolean);
  return parts.length >= 2 ? (parts[0][0] + parts[1][0]).toUpperCase() : (name[0] || '?').toUpperCase();
}

export function avatarColor(name = '') {
  const colors = ['#10b981','#3b82f6','#8b5cf6','#f59e0b','#ef4444','#06b6d4','#ec4899'];
  let hash = 0;
  for (const c of name) hash = (hash * 31 + c.charCodeAt(0)) & 0xffffffff;
  return colors[Math.abs(hash) % colors.length];
}

function getRealCoords(lat, lng) {
  const pLat = parseFloat(lat);
  const pLng = parseFloat(lng);
  if (Number.isFinite(pLat) && Number.isFinite(pLng) && pLat !== 0 && pLng !== 0) {
    return [pLat, pLng];
  }
  return null;
}

async function initAdminMap() {
  const mapContainer = document.getElementById('adminGeoMap');
  if (!mapContainer || typeof window.L === 'undefined') return;

  if (window._adminLeafletMap) {
    try { window._adminLeafletMap.remove(); } catch (_) {}
    window._adminLeafletMap = null;
  }

  try {
    const map = window.L.map('adminGeoMap', {
      center: [16.5062, 80.6480],
      zoom: 8,
      zoomControl: true,
      attributionControl: true
    });
    window._adminLeafletMap = map;

    window.L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      maxZoom: 19,
      subdomains: 'abcd',
      attribution: '© OpenStreetMap © CARTO'
    }).addTo(map);

    const jobLayer = window.L.layerGroup().addTo(map);
    const workerLayer = window.L.layerGroup().addTo(map);
    const machineryLayer = window.L.layerGroup().addTo(map);
    window._adminMapLayers = { jobLayer, workerLayer, machineryLayer };

    const [jData, uData, mData] = await Promise.all([
      api.getJobs('?limit=100').catch(() => ({ jobs: [] })),
      api.getUsers('?limit=100').catch(() => ({ users: [] })),
      api.getMachinery('?limit=100').catch(() => ({ machinery: [] }))
    ]);

    const jobs = jData.jobs || [];
    const users = (uData.users || []).filter(u => u.role === 'worker');
    const machinery = mData.machinery || [];

    let plottedJobs = 0, plottedWorkers = 0, plottedMachinery = 0;
    const allCoords = [];

    jobs.forEach((job) => {
      const coords = getRealCoords(job.farmLatitude ?? job.latitude, job.farmLongitude ?? job.longitude);
      if (!coords) return;
      plottedJobs++;
      allCoords.push(coords);
      const icon = window.L.divIcon({
        className: 'map-custom-marker',
        html: `<div style="background:#10b981;color:#042217;width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:14px;box-shadow:0 3px 10px rgba(0,0,0,0.4);border:2px solid #fff;cursor:pointer">🌾</div>`,
        iconSize: [30, 30], iconAnchor: [15, 15]
      });
      const marker = window.L.marker(coords, { icon });
      marker.bindPopup(`<div style="font-family:Plus Jakarta Sans,sans-serif;font-size:12px;padding:4px">
        <div style="font-weight:800;font-size:13.5px;color:#059669;margin-bottom:4px">🌾 ${escapeHtml(job.workType)}</div>
        <div><strong>Farmer:</strong> ${escapeHtml(job.farmer?.name || '—')}</div>
        <div><strong>Wage:</strong> ₹${job.payPerDay || 0}/day · ${job.workersNeeded || 1} workers</div>
        <button onclick="window._inspectJob('${job.id}')" style="margin-top:8px;width:100%;padding:6px;background:#059669;color:#fff;border:none;border-radius:6px;font-weight:700;font-size:11px;cursor:pointer">Inspect Job</button>
      </div>`);
      jobLayer.addLayer(marker);
    });

    users.forEach((worker) => {
      const coords = getRealCoords(worker.location?.latitude ?? worker.latitude, worker.location?.longitude ?? worker.longitude);
      if (!coords) return;
      plottedWorkers++;
      allCoords.push(coords);
      const icon = window.L.divIcon({
        className: 'map-custom-marker',
        html: `<div style="background:#3b82f6;color:#fff;width:28px;height:28px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:13px;box-shadow:0 3px 10px rgba(0,0,0,0.4);border:2px solid #fff;cursor:pointer">👷</div>`,
        iconSize: [28, 28], iconAnchor: [14, 14]
      });
      const marker = window.L.marker(coords, { icon });
      marker.bindPopup(`<div style="font-family:Plus Jakarta Sans,sans-serif;font-size:12px;padding:4px">
        <div style="font-weight:800;font-size:13.5px;color:#2563eb;margin-bottom:4px">👷 ${escapeHtml(worker.name || 'Worker')}</div>
        <div><strong>Phone:</strong> ${escapeHtml(worker.phone)}</div>
        <div><strong>Village:</strong> ${escapeHtml(worker.village || '—')}</div>
        <button onclick="window._inspectUser('${worker.id}')" style="margin-top:8px;width:100%;padding:6px;background:#2563eb;color:#fff;border:none;border-radius:6px;font-weight:700;font-size:11px;cursor:pointer">Inspect Worker</button>
      </div>`);
      workerLayer.addLayer(marker);
    });

    machinery.forEach((mach) => {
      const coords = getRealCoords(mach.latitude, mach.longitude);
      if (!coords) return;
      plottedMachinery++;
      allCoords.push(coords);
      const icon = window.L.divIcon({
        className: 'map-custom-marker',
        html: `<div style="background:#f59e0b;color:#1f1300;width:28px;height:28px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:13px;box-shadow:0 3px 10px rgba(0,0,0,0.4);border:2px solid #fff;cursor:pointer">🚜</div>`,
        iconSize: [28, 28], iconAnchor: [14, 14]
      });
      const marker = window.L.marker(coords, { icon });
      marker.bindPopup(`<div style="font-family:Plus Jakarta Sans,sans-serif;font-size:12px;padding:4px">
        <div style="font-weight:800;font-size:13.5px;color:#d97706;margin-bottom:4px">🚜 ${escapeHtml(mach.name)}</div>
        <div><strong>Type:</strong> ${escapeHtml(mach.type || 'Tractor')} · ₹${mach.pricePerHour || 0}/hr</div>
        <div><strong>Owner:</strong> ${escapeHtml(mach.owner?.name || 'Owner')}</div>
        <button onclick="window._cpNavigate('machinery')" style="margin-top:8px;width:100%;padding:6px;background:#d97706;color:#fff;border:none;border-radius:6px;font-weight:700;font-size:11px;cursor:pointer">Open Machinery</button>
      </div>`);
      machineryLayer.addLayer(marker);
    });

    window._adminAllMapCoords = allCoords;

    const totalPlotted = plottedJobs + plottedWorkers + plottedMachinery;
    const totalEntities = jobs.length + users.length + machinery.length;
    const statusEl = document.getElementById('mapGpsStatus');
    if (statusEl) {
      statusEl.textContent = `${totalPlotted} entities with live GPS plotted (${Math.max(0, totalEntities - totalPlotted)} without GPS coordinates)`;
    }

    const setBtn = (f, txt) => {
      const b = document.querySelector(`.map-filter-btn[data-filter=${f}]`);
      if (b) b.textContent = txt;
    };
    setBtn('all', `All (${totalPlotted})`);
    setBtn('jobs', `🌾 Jobs (${plottedJobs})`);
    setBtn('workers', `👷 Workers (${plottedWorkers})`);
    setBtn('machinery', `🚜 Machinery (${plottedMachinery})`);

    setTimeout(() => {
      if (!window._adminLeafletMap || window._adminLeafletMap !== map) return;
      if (mapContainer.offsetParent === null) return;
      try {
        map.invalidateSize();
        if (allCoords.length > 0) map.fitBounds(allCoords, { padding: [30, 30], maxZoom: 13 });
      } catch (_) {}
    }, 180);
  } catch (err) {
    console.error('Error rendering Leaflet map:', err);
  }
}

window._fitAdminMap = () => {
  if (window._adminLeafletMap && window._adminAllMapCoords?.length > 0) {
    window._adminLeafletMap.fitBounds(window._adminAllMapCoords, { padding: [30, 30], maxZoom: 13 });
  }
};

window._filterAdminMap = (filterType, btnEl) => {
  if (!window._adminLeafletMap || !window._adminMapLayers) return;
  const { jobLayer, workerLayer, machineryLayer } = window._adminMapLayers;
  const map = window._adminLeafletMap;

  document.querySelectorAll('.map-filter-btn').forEach(b => { b.className = 'btn btn-xs btn-outline map-filter-btn'; });
  if (btnEl) btnEl.className = 'btn btn-xs btn-primary map-filter-btn';

  const show = (layer, yes) => {
    if (yes && !map.hasLayer(layer)) map.addLayer(layer);
    if (!yes && map.hasLayer(layer)) map.removeLayer(layer);
  };
  show(jobLayer, filterType === 'all' || filterType === 'jobs');
  show(workerLayer, filterType === 'all' || filterType === 'workers');
  show(machineryLayer, filterType === 'all' || filterType === 'machinery');
};
