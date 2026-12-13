import { api, escapeHtml } from '../api.js';

let currentPage = 1;
const PAGE_LIMIT = 50;
let filters = { search: '', status: '' };
let cachedDisputes = [];

function statusBadge(status) {
  const s = String(status || 'pending').toLowerCase();
  if (s === 'resolved') return '<span class="badge badge-green">Resolved</span>';
  if (s === 'dismissed') return '<span class="badge badge-gray">Dismissed</span>';
  if (s === 'investigating') return '<span class="badge badge-amber">Investigating</span>';
  return '<span class="badge badge-red">Pending</span>';
}

export async function loadDisputes(container) {
  if (!container) container = document.getElementById('page-disputes');
  if (!container) return;

  container.innerHTML = `
    <div id="disputeKpis" class="kpi-strip" style="margin-bottom:18px;">
      <div class="stat-card clickable ${filters.status === '' ? 'active-kpi' : ''}" data-dfilter="">
        <div class="stat-label">All Disputes</div>
        <div class="stat-value" id="dKpiAll">—</div>
      </div>
      <div class="stat-card clickable ${filters.status === 'pending' ? 'active-kpi' : ''}" data-dfilter="pending">
        <div class="stat-label">Open / Pending</div>
        <div class="stat-value" id="dKpiPending" style="color:var(--danger);">—</div>
      </div>
      <div class="stat-card clickable ${filters.status === 'investigating' ? 'active-kpi' : ''}" data-dfilter="investigating">
        <div class="stat-label">Investigating</div>
        <div class="stat-value" id="dKpiInvestigating" style="color:var(--accent);">—</div>
      </div>
      <div class="stat-card clickable ${filters.status === 'resolved' ? 'active-kpi' : ''}" data-dfilter="resolved">
        <div class="stat-label">Resolved</div>
        <div class="stat-value" id="dKpiResolved" style="color:var(--primary);">—</div>
      </div>
    </div>

    <div class="card">
      <div class="card-header" style="flex-wrap:wrap;gap:12px;">
        <div>
          <h3 style="margin:0;">Dispute Resolution Queue</h3>
          <span style="font-size:12px;color:var(--text-muted);">Click a triage card above or filter below to investigate claims</span>
        </div>
        <div class="filters-bar" style="margin:0;">
          <input id="disputeSearch" class="search-input" type="search" placeholder="Search category, description, initiator..." value="${escapeHtml(filters.search)}" />
          <select id="disputeStatusFilter" class="filter-select">
            <option value="">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="investigating">Investigating</option>
            <option value="resolved">Resolved</option>
            <option value="dismissed">Dismissed</option>
          </select>
        </div>
      </div>

      <div id="disputeActiveFilters" class="active-filters" style="padding:10px 20px 0;"></div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>Raised By</th>
              <th>Job / Payment</th>
              <th>Category &amp; Details</th>
              <th>Status</th>
              <th>Filed On</th>
              <th>Triage &amp; Action</th>
            </tr>
          </thead>
          <tbody id="disputesBody">
            <tr><td colspan="7" style="text-align:center;padding:32px;color:var(--text-muted);">Loading disputes...</td></tr>
          </tbody>
        </table>
      </div>
      <div id="disputesPagination" class="pagination-bar" style="padding:14px 20px;display:flex;justify-content:space-between;align-items:center;"></div>
    </div>
  `;

  bindDisputeEvents();
  await fetchDisputes();
}

function bindDisputeEvents() {
  document.querySelectorAll('#disputeKpis .stat-card[data-dfilter]').forEach((card) => {
    card.onclick = () => {
      filters.status = card.dataset.dfilter || '';
      currentPage = 1;
      const sel = document.getElementById('disputeStatusFilter');
      if (sel) sel.value = filters.status;
      document.querySelectorAll('#disputeKpis .stat-card').forEach((c) => c.classList.remove('active-kpi'));
      card.classList.add('active-kpi');
      fetchDisputes();
    };
  });

  let timer = null;
  document.getElementById('disputeSearch')?.addEventListener('input', (e) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      filters.search = e.target.value.trim();
      currentPage = 1;
      fetchDisputes();
    }, 280);
  });

  const statusSel = document.getElementById('disputeStatusFilter');
  if (statusSel) {
    statusSel.value = filters.status;
    statusSel.onchange = (e) => {
      filters.status = e.target.value;
      currentPage = 1;
      document.querySelectorAll('#disputeKpis .stat-card').forEach((c) => {
        c.classList.toggle('active-kpi', (c.dataset.dfilter || '') === filters.status);
      });
      fetchDisputes();
    };
  }

  const cancelBtn = document.getElementById('resolveDisputeCancel');
  const submitBtn = document.getElementById('resolveDisputeSubmit');
  const modal = document.getElementById('resolveDisputeModal');
  if (cancelBtn && modal) cancelBtn.onclick = () => modal.classList.remove('open');
  if (submitBtn) {
    submitBtn.onclick = async () => {
      const id = document.getElementById('resolveDisputeId')?.value;
      const status = document.getElementById('resolveDisputeStatus')?.value;
      const resolutionDetails = document.getElementById('resolveDisputeComments')?.value?.trim() || '';
      if (!id || !status) return;
      try {
        await api.updateDispute(id, { status, resolutionDetails });
        if (modal) modal.classList.remove('open');
        if (window.showToast) window.showToast(`Dispute marked ${status}`);
        await fetchDisputes();
      } catch (err) {
        if (window.showToast) window.showToast(err.message, 'error');
        else alert('Failed to update dispute: ' + err.message);
      }
    };
  }
}

function renderActiveFilterChips() {
  const el = document.getElementById('disputeActiveFilters');
  if (!el) return;
  const chips = [];
  if (filters.search) chips.push({ key: 'search', label: `Search: "${filters.search}"` });
  if (filters.status) chips.push({ key: 'status', label: `Status: ${filters.status}` });
  if (!chips.length) { el.innerHTML = ''; return; }

  el.innerHTML = chips.map((c) => `
    <span class="filter-chip" data-clear="${escapeHtml(c.key)}">${escapeHtml(c.label)} ✕</span>
  `).join('');
  el.querySelectorAll('.filter-chip[data-clear]').forEach((chip) => {
    chip.onclick = () => {
      const k = chip.dataset.clear;
      filters[k] = '';
      if (k === 'search') { const s = document.getElementById('disputeSearch'); if (s) s.value = ''; }
      if (k === 'status') { const s = document.getElementById('disputeStatusFilter'); if (s) s.value = ''; }
      currentPage = 1;
      fetchDisputes();
    };
  });
}

async function refreshTriageCounts() {
  try {
    const res = await api.getDisputes('?page=1&limit=100');
    const all = res.disputes || res.data || [];
    const total = res.total ?? all.length;
    const pending = all.filter((d) => String(d.status || 'pending').toLowerCase() === 'pending').length;
    const investigating = all.filter((d) => String(d.status || '').toLowerCase() === 'investigating').length;
    const resolved = all.filter((d) => ['resolved', 'dismissed'].includes(String(d.status || '').toLowerCase())).length;

    const set = (id, val) => { const n = document.getElementById(id); if (n) n.textContent = val; };
    set('dKpiAll', total);
    set('dKpiPending', pending);
    set('dKpiInvestigating', investigating);
    set('dKpiResolved', resolved);
  } catch { /* non-blocking */ }
}

async function fetchDisputes() {
  renderActiveFilterChips();
  refreshTriageCounts();
  const tbody = document.getElementById('disputesBody');
  if (!tbody) return;

  try {
    const params = new URLSearchParams({ page: String(currentPage), limit: String(PAGE_LIMIT) });
    if (filters.search) params.set('search', filters.search);
    if (filters.status) params.set('status', filters.status);

    const res = await api.getDisputes(`?${params.toString()}`);
    const rows = res.disputes || res.data || [];
    cachedDisputes = rows;
    const pag = {
      page: res.page || currentPage,
      totalPages: res.pages || res.pagination?.pages || 1,
      total: res.total ?? rows.length,
    };

    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:32px;color:var(--text-muted);">No disputes match the active filter.</td></tr>';
    } else {
      tbody.innerHTML = rows.map((d) => {
        const reporter = d.initiator?.name || d.raisedBy?.name || d.user?.name || 'User';
        const jobTitle = d.job?.workType || (d.jobId ? `Job #${String(d.jobId).slice(-6)}` : 'General');
        const payInfo = d.payment?.amount ? ` · ₹${d.payment.amount}` : '';
        const dt = d.createdAt ? new Date(d.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : '—';
        const st = String(d.status || 'pending').toLowerCase();
        return `
          <tr>
            <td><span class="mono" style="font-size:11px;color:var(--text-muted);">${escapeHtml(String(d.id || '').slice(-8))}</span></td>
            <td>
              <strong>${escapeHtml(reporter)}</strong>
              <div style="font-size:11px;color:var(--text-muted);">${escapeHtml(d.initiator?.phone || d.initiator?.role || '')}</div>
            </td>
            <td><span style="font-size:12px;">${escapeHtml(jobTitle + payInfo)}</span></td>
            <td style="max-width:280px;">
              <div style="font-weight:600;color:var(--text);">${escapeHtml(d.category || d.reason || 'Reported Issue')}</div>
              <div style="font-size:12px;color:var(--text-muted);white-space:normal;">${escapeHtml(d.description || d.resolutionDetails || '')}</div>
            </td>
            <td>${statusBadge(st)}</td>
            <td style="font-size:12px;color:var(--text-muted);">${escapeHtml(dt)}</td>
            <td>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                ${st === 'pending' ? `<button class="btn btn-xs btn-secondary" onclick="window._updateDisputeStatus('${escapeHtml(d.id)}', 'investigating')">🔍 Investigate</button>` : ''}
                <button class="btn btn-xs btn-primary" onclick="window._openResolveDisputeModal('${escapeHtml(d.id)}')">⚖️ Resolve</button>
              </div>
            </td>
          </tr>
        `;
      }).join('');
    }

    const pagEl = document.getElementById('disputesPagination');
    if (pagEl) {
      pagEl.innerHTML = `
        <span style="font-size:12px;color:var(--text-muted);">Page ${pag.page} of ${pag.totalPages} (${pag.total} disputes)</span>
        <div style="display:flex;gap:8px;">
          <button class="btn btn-xs btn-secondary" ${pag.page <= 1 ? 'disabled' : ''} onclick="window._disputesPage(${pag.page - 1})">← Prev</button>
          <button class="btn btn-xs btn-secondary" ${pag.page >= pag.totalPages ? 'disabled' : ''} onclick="window._disputesPage(${pag.page + 1})">Next →</button>
        </div>
      `;
    }
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="7" style="color:var(--danger);text-align:center;padding:24px;">Error loading disputes: ${escapeHtml(err.message)}</td></tr>`;
  }
}

window._disputesPage = (p) => { if (p >= 1) { currentPage = p; fetchDisputes(); } };

window._updateDisputeStatus = async (id, status) => {
  try {
    await api.updateDispute(id, { status, resolutionDetails: 'Marked investigating by admin' });
    if (window.showToast) window.showToast(`Dispute marked ${status}`);
    await fetchDisputes();
  } catch (err) {
    if (window.showToast) window.showToast(err.message, 'error');
  }
};

window._openResolveDisputeModal = (id) => {
  const d = cachedDisputes.find((x) => String(x.id) === String(id));
  const modal = document.getElementById('resolveDisputeModal');
  if (!modal) return;
  document.getElementById('resolveDisputeId').value = id;
  document.getElementById('resolveDisputeSubtitle').textContent = d
    ? `${d.initiator?.name || 'User'} • ${d.category || d.reason || 'Dispute'}`
    : `Dispute ID: ${id}`;
  document.getElementById('resolveDisputeStatus').value = d?.status === 'dismissed' ? 'dismissed' : 'resolved';
  document.getElementById('resolveDisputeComments').value = d?.resolutionDetails || '';
  modal.classList.add('open');
};
