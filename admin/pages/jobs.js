import { api, escapeHtml } from '../api.js';

let allJobs = [];
let page = 1;
let totalEntries = 0;
let totalPages = 1;
const PER_PAGE = 10;
let sortField = 'createdAt';
let sortOrder = 'desc';
let searchTimer = null;
let minDailyWage = 400;

export async function loadJobs() {
  const el = document.getElementById('page-jobs');
  const pre = window.__adminPreFilter || {};
  window.__adminPreFilter = null;

  el.innerHTML = `
    <div class="kpi-strip" id="jobWageSummaryCards" style="margin-bottom:18px">
      <div class="stat-card" style="padding:16px 18px">
        <div class="stat-label">💼 Total Jobs</div>
        <div class="stat-value" style="font-size:26px" id="wageCardTotalJobs">0</div>
        <div class="stat-sub">Matching current query</div>
      </div>
      <div class="stat-card" style="padding:16px 18px">
        <div class="stat-label">💰 Page Wage Volume</div>
        <div class="stat-value" style="font-size:26px;color:var(--primary-dark)" id="wageCardTotalVolume">₹0</div>
        <div class="stat-sub">Pay/day × Workers</div>
      </div>
      <div class="stat-card" style="padding:16px 18px">
        <div class="stat-label">📊 Avg Daily Wage</div>
        <div class="stat-value" style="font-size:26px;color:var(--accent)" id="wageCardAvgWage">₹0</div>
        <div class="stat-sub" id="wageCardComplianceSub">Min floor: ₹400/day</div>
      </div>
      <div class="stat-card" style="padding:16px 18px">
        <div class="stat-label">🏗️ Sector Split</div>
        <div class="stat-value" style="font-size:22px;color:#38bdf8" id="wageCardSectorSplit">0 / 0</div>
        <div class="stat-sub">Construction / Agri</div>
      </div>
    </div>

    <div class="page-toolbar">
      <div class="pill-tabs" id="jobStatusPills" style="margin-bottom:0">
        <button class="pill-tab active" data-jstatus="">All Jobs</button>
        <button class="pill-tab" data-jstatus="open">🟢 Live / Open</button>
        <button class="pill-tab" data-jstatus="pending">Pending</button>
        <button class="pill-tab" data-jstatus="accepted">Accepted</button>
        <button class="pill-tab" data-jstatus="in_progress">In Progress</button>
        <button class="pill-tab" data-jstatus="completed">Completed</button>
        <button class="pill-tab" data-jstatus="cancelled">Cancelled</button>
      </div>
      <button class="btn btn-sm btn-secondary" id="exportJobsCsvBtn">📥 Export CSV</button>
    </div>

    <div class="card">
      <div class="card-header" style="flex-wrap:wrap;gap:12px">
        <div>
          <h3>Contracts &amp; Wage Ledger</h3>
          <span class="card-sub">Monitor work orders, minimum wage floor compliance &amp; crew attendance</span>
        </div>
        <div class="filters-bar" style="margin:0">
          <div class="search-box" style="min-width:220px">
            <span class="search-icon">🔍</span>
            <input type="text" id="jobSearch" placeholder="Search work, farmer, village..." />
          </div>
          <select class="filter-select" id="jobSectorFilter">
            <option value="">🌐 Sector: All</option>
            <option value="agriculture">🌾 Agriculture</option>
            <option value="construction">🏗️ Construction</option>
          </select>
          <select class="filter-select" id="jobStatusFilter" style="display:none">
            <option value="">All</option>
            <option value="open">Open</option>
            <option value="pending">Pending</option>
            <option value="accepted">Accepted</option>
            <option value="in_progress">In Progress</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>
          <select class="filter-select" id="jobTypeFilter">
            <option value="">⚙️ Type: All</option>
            <option value="Harvesting">Harvesting</option>
            <option value="Sowing">Sowing</option>
            <option value="Irrigation">Irrigation</option>
            <option value="Labour">Labour</option>
            <option value="Tractor">Tractor</option>
            <option value="Masonry">Masonry</option>
            <option value="Carpentry">Carpentry</option>
            <option value="Plumbing">Plumbing</option>
            <option value="Electrical">Electrical</option>
            <option value="Welding">Welding</option>
            <option value="Earthwork">Earthwork</option>
            <option value="Concrete">Concrete</option>
          </select>
        </div>
      </div>

      <div class="table-wrap">
        <table>
          <thead><tr>
            <th class="sort-header" data-sort="workType">Work Type <span id="sort-workType-icon">↕</span></th>
            <th>Employer</th>
            <th>Location</th>
            <th class="sort-header" data-sort="workersNeeded">Crew <span id="sort-workersNeeded-icon">↕</span></th>
            <th class="sort-header" data-sort="payPerDay">Wage <span id="sort-payPerDay-icon">↕</span></th>
            <th class="sort-header" data-sort="status">Status <span id="sort-status-icon">↕</span></th>
            <th class="sort-header" data-sort="attendanceCount">Logs <span id="sort-attendanceCount-icon">↕</span></th>
            <th class="sort-header" data-sort="createdAt">Posted <span id="sort-createdAt-icon">↕</span></th>
            <th>Update</th>
          </tr></thead>
          <tbody id="jobsBody"><tr><td colspan="9" class="table-loading"><div class="spinner"></div></td></tr></tbody>
        </table>
      </div>
      <div class="pagination" id="jobsPagination" style="display:none"></div>
    </div>`;

  if (pre.status) {
    el.querySelector('#jobStatusFilter').value = pre.status;
    el.querySelectorAll('#jobStatusPills .pill-tab').forEach(b => {
      b.classList.toggle('active', b.dataset.jstatus === pre.status);
    });
  }

  el.querySelectorAll('#jobStatusPills .pill-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      el.querySelectorAll('#jobStatusPills .pill-tab').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      el.querySelector('#jobStatusFilter').value = btn.dataset.jstatus;
      page = 1;
      fetchAndRenderJobs();
    });
  });

  el.querySelector('#jobSearch').addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { page = 1; fetchAndRenderJobs(); }, 250);
  });
  el.querySelector('#jobSectorFilter').addEventListener('change', () => { page = 1; renderJobs(); });
  el.querySelector('#jobTypeFilter').addEventListener('change', () => { page = 1; fetchAndRenderJobs(); });
  el.querySelector('#exportJobsCsvBtn').addEventListener('click', exportJobsCsv);

  el.querySelectorAll('.sort-header').forEach(header => {
    header.addEventListener('click', () => {
      const field = header.dataset.sort;
      if (sortField === field) sortOrder = sortOrder === 'asc' ? 'desc' : 'asc';
      else { sortField = field; sortOrder = 'asc'; }
      renderJobs();
    });
  });

  api.getSettings().then(res => {
    const floor = parseFloat(res.settings?.['wages.minDailyWage']);
    if (Number.isFinite(floor)) {
      minDailyWage = floor;
      const sub = document.getElementById('wageCardComplianceSub');
      if (sub) sub.textContent = `Min floor: ₹${minDailyWage}/day`;
    }
  }).catch(() => {});

  await fetchAndRenderJobs();
}

async function fetchAndRenderJobs() {
  const status = document.getElementById('jobStatusFilter')?.value || '';
  const type   = document.getElementById('jobTypeFilter')?.value || '';
  const search = document.getElementById('jobSearch')?.value.trim() || '';

  const params = new URLSearchParams();
  params.set('page', String(page));
  params.set('limit', String(PER_PAGE));
  if (status) params.set('status', status);
  if (type) params.set('workType', type);
  if (search) params.set('search', search);

  try {
    const data = await api.getJobs(`?${params.toString()}`);
    allJobs = data.jobs || [];
    totalEntries = data.total ?? allJobs.length;
    totalPages = data.pages ?? (Math.ceil(totalEntries / PER_PAGE) || 1);
    renderJobs();
  } catch (e) {
    document.getElementById('jobsBody').innerHTML = `<tr><td colspan="9" class="table-empty">❌ ${escapeHtml(e.message)}</td></tr>`;
  }
}

function isConstructionJob(workType) {
  const wt = (workType || '').toLowerCase();
  return wt.includes('const') || wt.includes('mason') || wt.includes('carpenter') || wt.includes('plumb') ||
         wt.includes('electr') || wt.includes('weld') || wt.includes('paint') || wt.includes('earthwork') ||
         wt.includes('excavat') || wt.includes('concrete') || wt.includes('scaffold') || wt.includes('machinery') ||
         wt.includes('మట్టి') || wt.includes('కాంక్రీట్') || wt.includes('మేస్త్రీ') || wt.includes('వడ్రంగి') ||
         wt.includes('ప్లంబర్') || wt.includes('ఎలక్ట్రీషియన్') || wt.includes('వెల్డర్') || wt.includes('పెయింటర్');
}

function renderJobs() {
  const sector = document.getElementById('jobSectorFilter')?.value || '';

  const totalVolume = allJobs.reduce((sum, j) => sum + (Number(j.payPerDay || 0) * Number(j.workersNeeded || 1)), 0);
  const avgWage = allJobs.length ? Math.round(allJobs.reduce((sum, j) => sum + Number(j.payPerDay || 0), 0) / allJobs.length) : 0;
  const constJobsCount = allJobs.filter(j => isConstructionJob(j.workType)).length;
  const agriJobsCount = allJobs.length - constJobsCount;

  const set = (id, v) => { const n = document.getElementById(id); if (n) n.textContent = v; };
  set('wageCardTotalJobs', totalEntries);
  set('wageCardTotalVolume', '₹' + totalVolume.toLocaleString('en-IN'));
  set('wageCardAvgWage', '₹' + avgWage.toLocaleString('en-IN') + '/day');
  set('wageCardSectorSplit', `${constJobsCount} Const / ${agriJobsCount} Agri`);

  const filtered = allJobs.filter(j => {
    const isConst = isConstructionJob(j.workType);
    if (sector === 'construction' && !isConst) return false;
    if (sector === 'agriculture' && isConst) return false;
    return true;
  });

  const sorted = [...filtered].sort((a, b) => {
    let valA = sortField === 'attendanceCount' ? (a._count?.attendances || 0) : a[sortField];
    let valB = sortField === 'attendanceCount' ? (b._count?.attendances || 0) : b[sortField];
    valA = valA || '';
    valB = valB || '';
    if (typeof valA === 'string') return sortOrder === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
    return sortOrder === 'asc' ? valA - valB : valB - valA;
  });

  setTimeout(() => {
    document.querySelectorAll('.sort-header span').forEach(span => { span.textContent = '↕'; span.style.color = 'var(--text-dim)'; });
    const activeIcon = document.getElementById(`sort-${sortField}-icon`);
    if (activeIcon) { activeIcon.textContent = sortOrder === 'asc' ? '↑' : '↓'; activeIcon.style.color = 'var(--primary-dark)'; }
  }, 0);

  const statusBadge = s => ({
    pending: 'badge-blue', accepted: 'badge-yellow', completed: 'badge-green',
    cancelled: 'badge-red', in_progress: 'badge-purple'
  }[s] || 'badge-gray');

  const rows = sorted.map(j => {
    const isConst = isConstructionJob(j.workType);
    const totalWage = Number(j.payPerDay || 0) * Number(j.workersNeeded || 1);
    const belowMin = Number(j.payPerDay || 0) < minDailyWage;
    const sectorTag = isConst
      ? `<span class="badge badge-amber" style="font-size:10px;margin-top:4px">🏗️ Construction</span>`
      : `<span class="badge badge-green" style="font-size:10px;margin-top:4px">🌾 Agriculture</span>`;

    return `
    <tr>
      <td>
        <strong style="cursor:pointer;text-decoration:underline;color:#fff" onclick="window._inspectJob('${j.id}')">${escapeHtml(j.workType)}</strong>
        <br>${sectorTag}
      </td>
      <td>${escapeHtml(j.farmer?.name) || '—'}<br><span style="color:var(--text-muted);font-size:12px">${escapeHtml(j.farmer?.phone) || ''}</span></td>
      <td style="color:var(--text-muted)">📍 ${escapeHtml(j.farmAddress || j.farmer?.village) || '—'}</td>
      <td><strong>${j.workersNeeded}</strong> · <span style="color:var(--text-muted);font-size:12px">${escapeHtml(j.workerType || 'indiv')}</span></td>
      <td>
        <span style="font-weight:800;color:var(--primary-dark)">₹${j.payPerDay}</span>/day
        ${belowMin ? `<span class="badge badge-red" style="font-size:9.5px;margin-left:4px">Below Min</span>` : ''}
        <div style="font-size:11px;color:var(--text-dim)">Total: ₹${totalWage.toLocaleString('en-IN')}</div>
      </td>
      <td><span class="badge ${statusBadge(j.status)}">${escapeHtml(j.status)}</span></td>
      <td><span class="badge badge-gray">${j._count?.attendances ?? 0}</span></td>
      <td style="color:var(--text-muted);font-size:12.5px">${new Date(j.createdAt).toLocaleDateString()}</td>
      <td>
        <select class="filter-select" style="font-size:12px;padding:6px 10px" onchange="window._updateJobStatus('${j.id}', this.value)">
          <option value="">Change status...</option>
          <option value="pending">Pending</option>
          <option value="accepted">Accepted</option>
          <option value="in_progress">In Progress</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </td>
    </tr>`;
  }).join('') || `<tr><td colspan="9" class="table-empty">No jobs found.</td></tr>`;

  document.getElementById('jobsBody').innerHTML = rows;

  const pag = document.getElementById('jobsPagination');
  if (totalPages > 1) {
    pag.style.display = 'flex';
    const btns = [];
    btns.push(`<button class="page-btn" onclick="window._jobsPage(${page - 1})" ${page <= 1 ? 'disabled' : ''}>‹</button>`);
    const range = new Set([1, totalPages, page, page - 1, page + 1].filter(p => p >= 1 && p <= totalPages));
    let prev = 0;
    [...range].sort((a, b) => a - b).forEach(p => {
      if (prev && p - prev > 1) btns.push(`<span class="page-btn" style="pointer-events:none">…</span>`);
      btns.push(`<button class="page-btn ${p === page ? 'active' : ''}" onclick="window._jobsPage(${p})">${p}</button>`);
      prev = p;
    });
    btns.push(`<button class="page-btn" onclick="window._jobsPage(${page + 1})" ${page >= totalPages ? 'disabled' : ''}>›</button>`);
    pag.innerHTML = `<div class="pagination-info">Showing ${(page - 1) * PER_PAGE + 1}–${Math.min(page * PER_PAGE, totalEntries)} of ${totalEntries} jobs</div><div class="pagination-btns">${btns.join('')}</div>`;
  } else {
    pag.style.display = totalEntries > 0 ? 'flex' : 'none';
    pag.innerHTML = `<div class="pagination-info">Showing ${totalEntries} job${totalEntries !== 1 ? 's' : ''}</div><div></div>`;
  }
}

window._jobsPage = (p) => { page = p; fetchAndRenderJobs(); };

window._updateJobStatus = async (id, status) => {
  if (!status) return;
  try {
    await api.updateJob(id, { status });
    window.showToast(`Job status updated to ${status}`);
    await fetchAndRenderJobs();
  } catch (e) { window.showToast(e.message, 'error'); }
};

async function exportJobsCsv() {
  try {
    const data = await api.getJobs('?limit=100&page=1');
    let list = data.jobs || [];
    for (let p = 2; p <= (data.pages || 1) && p <= 10; p++) {
      const next = await api.getJobs(`?limit=100&page=${p}`);
      list = list.concat(next.jobs || []);
    }
    const rows = [['ID', 'Work Type', 'Farmer Name', 'Farmer Phone', 'Village', 'Workers Needed', 'Pay Per Day', 'Status', 'Attendance Count', 'Created At']];
    list.forEach(j => rows.push([
      `"${j.id}"`, `"${(j.workType || '').replace(/"/g, '""')}"`, `"${(j.farmer?.name || '').replace(/"/g, '""')}"`,
      `"${j.farmer?.phone || ''}"`, `"${(j.farmer?.village || '').replace(/"/g, '""')}"`,
      j.workersNeeded, j.payPerDay, `"${j.status}"`, j._count?.attendances ?? 0,
      `"${new Date(j.createdAt).toLocaleDateString()}"`
    ]));
    const csv = rows.map(r => r.join(',')).join('\n');
    const a = document.createElement('a');
    a.href = `data:text/csv,${encodeURIComponent(csv)}`;
    a.download = `jobs_${Date.now()}.csv`;
    a.click();
    window.showToast(`Exported ${list.length} jobs`);
  } catch (e) { window.showToast(e.message, 'error'); }
}
