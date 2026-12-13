import { api, escapeHtml } from '../api.js';

let allLogs = [];
let sortField = 'createdAt';
let sortOrder = 'desc';
let searchTerm = '';
let shiftFilter = '';

function formatDuration(checkIn, checkOut) {
  if (!checkIn) return '—';
  const start = new Date(checkIn).getTime();
  const end = checkOut ? new Date(checkOut).getTime() : Date.now();
  const mins = Math.max(0, Math.round((end - start) / 60000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return checkOut ? `${h}h ${m}m` : `${h}h ${m}m (live)`;
}

export async function loadAttendance(container) {
  if (!container) container = document.getElementById('page-attendance');
  if (!container) return;

  container.innerHTML = `
    <div id="attKpis" class="kpi-strip" style="margin-bottom:18px;">
      <div class="stat-card"><div class="stat-label">Total Check-Ins</div><div class="stat-value" id="aKpiTotal">—</div></div>
      <div class="stat-card"><div class="stat-label">Active Shifts Now</div><div class="stat-value" id="aKpiActive" style="color:var(--primary);">—</div></div>
      <div class="stat-card"><div class="stat-label">Completed Shifts</div><div class="stat-value" id="aKpiDone" style="color:var(--info);">—</div></div>
      <div class="stat-card"><div class="stat-label">Avg Shift Duration</div><div class="stat-value" id="aKpiAvg" style="color:var(--accent);">—</div></div>
    </div>

    <div class="card">
      <div class="card-header" style="flex-wrap:wrap;gap:12px;">
        <div>
          <h3 style="margin:0;">GPS Attendance &amp; Field Shift Logs</h3>
          <span style="font-size:12px;color:var(--text-muted);">Live geofenced worker check-in and check-out telemetry</span>
        </div>
        <div class="filters-bar" style="margin:0;">
          <input id="attSearch" class="search-input" type="search" placeholder="Search worker, job, status..." value="${escapeHtml(searchTerm)}" />
          <select id="attStatusFilter" class="filter-select">
            <option value="">All Shifts</option>
            <option value="active">Active (On Site)</option>
            <option value="completed">Checked Out</option>
          </select>
          <button id="exportAttendanceCsvBtn" class="btn btn-sm btn-secondary" type="button">📥 Export CSV</button>
        </div>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th data-asort="worker" style="cursor:pointer;">Worker</th>
              <th>Job</th>
              <th data-asort="checkIn" style="cursor:pointer;">Check-In</th>
              <th data-asort="checkOut" style="cursor:pointer;">Check-Out</th>
              <th>Duration</th>
              <th>Shift State</th>
              <th data-asort="createdAt" style="cursor:pointer;">Date</th>
            </tr>
          </thead>
          <tbody id="attendanceBody">
            <tr><td colspan="7" style="text-align:center;padding:30px;color:var(--text-muted);">Loading attendance logs...</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('attSearch')?.addEventListener('input', (e) => {
    searchTerm = e.target.value.trim().toLowerCase();
    renderAttendanceTable();
  });
  document.getElementById('attStatusFilter')?.addEventListener('change', (e) => {
    shiftFilter = e.target.value;
    renderAttendanceTable();
  });
  document.getElementById('exportAttendanceCsvBtn')?.addEventListener('click', exportAttendanceCsv);
  document.querySelectorAll('th[data-asort]').forEach((th) => {
    th.onclick = () => {
      const f = th.dataset.asort;
      if (sortField === f) sortOrder = sortOrder === 'asc' ? 'desc' : 'asc';
      else { sortField = f; sortOrder = 'desc'; }
      renderAttendanceTable();
    };
  });

  try {
    const res = await api.getAttendance();
    allLogs = res.records || res.attendance || res.data || [];
    updateAttendanceKpis();
    renderAttendanceTable();
  } catch (err) {
    const tbody = document.getElementById('attendanceBody');
    if (tbody) tbody.innerHTML = `<tr><td colspan="7" style="color:var(--danger);text-align:center;padding:24px;">Error: ${escapeHtml(err.message)}</td></tr>`;
  }
}

function getTimes(l) {
  return {
    ci: l.checkInTime || l.checkIn || null,
    co: l.checkOutTime || l.checkOut || null,
  };
}

function updateAttendanceKpis() {
  const total = allLogs.length;
  const active = allLogs.filter((l) => { const t = getTimes(l); return t.ci && !t.co; }).length;
  const done = allLogs.filter((l) => { const t = getTimes(l); return t.ci && t.co; });
  let avgStr = '—';
  if (done.length) {
    const totalMins = done.reduce((acc, l) => {
      const t = getTimes(l);
      return acc + Math.max(0, (new Date(t.co) - new Date(t.ci)) / 60000);
    }, 0);
    const avgM = Math.round(totalMins / done.length);
    avgStr = `${Math.floor(avgM / 60)}h ${avgM % 60}m`;
  }

  const set = (id, v) => { const n = document.getElementById(id); if (n) n.textContent = v; };
  set('aKpiTotal', total);
  set('aKpiActive', active);
  set('aKpiDone', done.length);
  set('aKpiAvg', avgStr);
}

function renderAttendanceTable() {
  const tbody = document.getElementById('attendanceBody');
  if (!tbody) return;

  let rows = allLogs.filter((l) => {
    const t = getTimes(l);
    const isActive = Boolean(t.ci && !t.co);
    if (shiftFilter === 'active' && !isActive) return false;
    if (shiftFilter === 'completed' && isActive) return false;
    if (searchTerm) {
      const hay = `${l.worker?.name || ''} ${l.worker?.phone || ''} ${l.job?.workType || ''} ${l.status || ''}`.toLowerCase();
      if (!hay.includes(searchTerm)) return false;
    }
    return true;
  });

  rows.sort((a, b) => {
    const ta = getTimes(a);
    const tb = getTimes(b);
    let va, vb;
    if (sortField === 'worker') { va = (a.worker?.name || '').toLowerCase(); vb = (b.worker?.name || '').toLowerCase(); }
    else if (sortField === 'checkIn') { va = new Date(ta.ci || 0).getTime(); vb = new Date(tb.ci || 0).getTime(); }
    else if (sortField === 'checkOut') { va = new Date(ta.co || 0).getTime(); vb = new Date(tb.co || 0).getTime(); }
    else { va = new Date(a.createdAt || ta.ci || 0).getTime(); vb = new Date(b.createdAt || tb.ci || 0).getTime(); }
    if (va < vb) return sortOrder === 'asc' ? -1 : 1;
    if (va > vb) return sortOrder === 'asc' ? 1 : -1;
    return 0;
  });

  if (!rows.length) {
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:30px;color:var(--text-muted);">No attendance logs match your filters.</td></tr>';
    return;
  }

  tbody.innerHTML = rows.map((l) => {
    const t = getTimes(l);
    const ci = t.ci ? new Date(t.ci).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '—';
    const co = t.co ? new Date(t.co).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '—';
    const dt = (l.createdAt || t.ci) ? new Date(l.createdAt || t.ci).toLocaleDateString('en-IN') : '—';
    const isActive = Boolean(t.ci && !t.co);
    const badge = isActive
      ? '<span class="badge badge-green">● Active On-Site</span>'
      : t.co
        ? '<span class="badge badge-blue">Checked Out</span>'
        : `<span class="badge badge-gray">${escapeHtml(l.status || 'logged')}</span>`;

    return `
      <tr>
        <td>
          <strong>${escapeHtml(l.worker?.name || 'Worker')}</strong>
          <div style="font-size:11px;color:var(--text-muted);">${escapeHtml(l.worker?.phone || '')}</div>
        </td>
        <td><span style="font-size:12px;">${escapeHtml(l.job?.workType || l.job?.title || 'Field Shift')}</span></td>
        <td><span class="mono" style="font-size:12px;">${escapeHtml(ci)}</span></td>
        <td><span class="mono" style="font-size:12px;">${escapeHtml(co)}</span></td>
        <td><strong>${escapeHtml(formatDuration(t.ci, t.co))}</strong></td>
        <td>${badge}</td>
        <td style="font-size:12px;color:var(--text-muted);">${escapeHtml(dt)}</td>
      </tr>
    `;
  }).join('');
}

function exportAttendanceCsv() {
  const header = ['ID', 'Worker', 'Job', 'CheckIn', 'CheckOut', 'Status'];
  const lines = [header.join(',')];
  allLogs.forEach((l) => {
    const t = getTimes(l);
    lines.push([
      l.id,
      l.worker?.name || '',
      l.job?.workType || '',
      t.ci || '',
      t.co || '',
      l.status || '',
    ].map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','));
  });
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `dinasari_attendance_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
}
