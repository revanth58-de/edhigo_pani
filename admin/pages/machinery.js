import { api, escapeHtml } from '../api.js';

let activeTab = 'inventory';
let mPage = 1;
let bPage = 1;
const LIMIT = 50;
let mFilters = { search: '', type: '', status: '' };
let bFilters = { search: '', status: '' };
let cachedMachinery = [];

function statusBadge(st) {
  const s = String(st || '').toLowerCase();
  if (s === 'available' || s === 'completed' || s === 'confirmed') return `<span class="badge badge-green">${escapeHtml(s)}</span>`;
  if (s === 'booked' || s === 'in_progress' || s === 'active' || s === 'pending') return `<span class="badge badge-amber">${escapeHtml(s)}</span>`;
  if (s === 'unavailable' || s === 'cancelled') return `<span class="badge badge-red">${escapeHtml(s)}</span>`;
  return `<span class="badge badge-gray">${escapeHtml(s || 'unknown')}</span>`;
}

export async function loadMachinery(container) {
  if (!container) container = document.getElementById('page-machinery');
  if (!container) return;

  container.innerHTML = `
    <div id="machineryKpis" class="kpi-strip" style="margin-bottom:18px;">
      <div class="stat-card"><div class="stat-label">Total Fleet</div><div class="stat-value" id="mKpiTotal">—</div></div>
      <div class="stat-card"><div class="stat-label">Available Now</div><div class="stat-value" id="mKpiAvail" style="color:var(--primary);">—</div></div>
      <div class="stat-card"><div class="stat-label">Unavailable / Offline</div><div class="stat-value" id="mKpiUnavail" style="color:var(--accent);">—</div></div>
      <div class="stat-card"><div class="stat-label">Rental Bookings</div><div class="stat-value" id="mKpiBookings" style="color:var(--info);">—</div></div>
    </div>

    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:16px;">
      <div class="pill-tabs" style="margin-bottom:0;">
        <button id="tabInventoryBtn" class="pill-tab ${activeTab === 'inventory' ? 'active' : ''}" type="button">
          🚜 Fleet Inventory (<span id="machineryCount">0</span>)
        </button>
        <button id="tabBookingsBtn" class="pill-tab ${activeTab === 'bookings' ? 'active' : ''}" type="button">
          📅 Rental Bookings (<span id="bookingsCount">0</span>)
        </button>
      </div>
      <button id="exportMachineryCsvBtn" class="btn btn-sm btn-secondary" type="button">📥 Export CSV</button>
    </div>

    <div id="inventoryPane" class="card" style="${activeTab === 'inventory' ? '' : 'display:none;'}">
      <div class="card-header" style="flex-wrap:wrap;gap:12px;">
        <h3 style="margin:0;">Registered Agricultural Machinery</h3>
        <div class="filters-bar" style="margin:0;">
          <input id="machinerySearch" class="search-input" type="search" placeholder="Search name, owner, phone..." value="${escapeHtml(mFilters.search)}" />
          <select id="machineryTypeFilter" class="filter-select">
            <option value="">All Types</option>
            <option value="Tractor">Tractor</option>
            <option value="Harvester">Harvester</option>
            <option value="Pump Set">Pump Set</option>
            <option value="Plough">Plough</option>
            <option value="Sprayer">Sprayer</option>
            <option value="Thresher">Thresher</option>
          </select>
          <select id="machineryStatusFilter" class="filter-select">
            <option value="">All Statuses</option>
            <option value="available">Available</option>
            <option value="unavailable">Unavailable</option>
          </select>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Machine</th>
              <th>Type</th>
              <th>Owner</th>
              <th>Rate / Hr</th>
              <th>Village / Bookings</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody id="machineryBody">
            <tr><td colspan="7" style="text-align:center;padding:30px;color:var(--text-muted);">Loading machinery fleet...</td></tr>
          </tbody>
        </table>
      </div>
      <div id="machineryPagination" class="pagination-bar" style="padding:14px 20px;display:flex;justify-content:space-between;align-items:center;"></div>
    </div>

    <div id="bookingsPane" class="card" style="${activeTab === 'bookings' ? '' : 'display:none;'}">
      <div class="card-header" style="flex-wrap:wrap;gap:12px;">
        <h3 style="margin:0;">Machinery Rental Bookings</h3>
        <div class="filters-bar" style="margin:0;">
          <input id="bookingSearch" class="search-input" type="search" placeholder="Search farmer, machine, owner..." value="${escapeHtml(bFilters.search)}" />
          <select id="bookingStatusFilter" class="filter-select">
            <option value="">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="confirmed">Confirmed</option>
            <option value="in_progress">In Progress</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Booking ID</th>
              <th>Machine</th>
              <th>Farmer / Renter</th>
              <th>Duration</th>
              <th>Total Cost</th>
              <th>Status</th>
              <th>Booked Date</th>
            </tr>
          </thead>
          <tbody id="bookingsBody">
            <tr><td colspan="7" style="text-align:center;padding:30px;color:var(--text-muted);">Loading bookings...</td></tr>
          </tbody>
        </table>
      </div>
      <div id="bookingsPagination" class="pagination-bar" style="padding:14px 20px;display:flex;justify-content:space-between;align-items:center;"></div>
    </div>
  `;

  bindMachineryEvents();
  await Promise.all([fetchInventory(), fetchBookings()]);
}

function bindMachineryEvents() {
  const tabInv = document.getElementById('tabInventoryBtn');
  const tabBook = document.getElementById('tabBookingsBtn');
  const invPane = document.getElementById('inventoryPane');
  const bookPane = document.getElementById('bookingsPane');

  if (tabInv && tabBook) {
    tabInv.onclick = () => {
      activeTab = 'inventory';
      tabInv.classList.add('active');
      tabBook.classList.remove('active');
      if (invPane) invPane.style.display = '';
      if (bookPane) bookPane.style.display = 'none';
    };
    tabBook.onclick = () => {
      activeTab = 'bookings';
      tabBook.classList.add('active');
      tabInv.classList.remove('active');
      if (bookPane) bookPane.style.display = '';
      if (invPane) invPane.style.display = 'none';
    };
  }

  let mTimer = null;
  document.getElementById('machinerySearch')?.addEventListener('input', (e) => {
    clearTimeout(mTimer);
    mTimer = setTimeout(() => { mFilters.search = e.target.value.trim(); mPage = 1; fetchInventory(); }, 280);
  });
  document.getElementById('machineryTypeFilter')?.addEventListener('change', (e) => {
    mFilters.type = e.target.value; mPage = 1; fetchInventory();
  });
  document.getElementById('machineryStatusFilter')?.addEventListener('change', (e) => {
    mFilters.status = e.target.value; mPage = 1; fetchInventory();
  });

  let bTimer = null;
  document.getElementById('bookingSearch')?.addEventListener('input', (e) => {
    clearTimeout(bTimer);
    bTimer = setTimeout(() => { bFilters.search = e.target.value.trim(); bPage = 1; fetchBookings(); }, 280);
  });
  document.getElementById('bookingStatusFilter')?.addEventListener('change', (e) => {
    bFilters.status = e.target.value; bPage = 1; fetchBookings();
  });

  document.getElementById('exportMachineryCsvBtn')?.addEventListener('click', exportMachineryCsv);

  const cancelBtn = document.getElementById('editMachineryCancel');
  const saveBtn = document.getElementById('editMachinerySave');
  const modal = document.getElementById('editMachineryModal');
  if (cancelBtn && modal) {
    cancelBtn.onclick = () => modal.classList.remove('open');
  }
  if (saveBtn) {
    saveBtn.onclick = async () => {
      const id = document.getElementById('editMachineryId')?.value;
      const name = document.getElementById('editMachineryName')?.value?.trim();
      const type = document.getElementById('editMachineryType')?.value;
      const pricePerHour = Number(document.getElementById('editMachineryRate')?.value || 0);
      const status = document.getElementById('editMachineryStatus')?.value;
      if (!id || !name) { alert('Machine name is required.'); return; }
      try {
        await api.updateMachinery(id, { name, type, pricePerHour, status });
        if (modal) modal.classList.remove('open');
        if (window.showToast) window.showToast('Machinery updated');
        await fetchInventory();
      } catch (err) {
        if (window.showToast) window.showToast(err.message, 'error');
        else alert('Failed to update machinery: ' + err.message);
      }
    };
  }
}

async function fetchInventory() {
  const tbody = document.getElementById('machineryBody');
  if (!tbody) return;
  try {
    const params = new URLSearchParams({ page: String(mPage), limit: String(LIMIT) });
    if (mFilters.search) params.set('search', mFilters.search);
    if (mFilters.type) params.set('type', mFilters.type);
    if (mFilters.status) params.set('status', mFilters.status);

    const res = await api.getMachinery(`?${params.toString()}`);
    const rows = res.machinery || res.data || [];
    cachedMachinery = rows;
    const pag = {
      page: res.pagination?.page || mPage,
      totalPages: res.pagination?.pages || res.pagination?.totalPages || 1,
      total: res.pagination?.total ?? rows.length,
    };

    const availCount = rows.filter((m) => String(m.status || '').toLowerCase() === 'available').length;
    const unavailCount = rows.length - availCount;
    const countEl = document.getElementById('machineryCount');
    if (countEl) countEl.textContent = pag.total;
    const set = (id, v) => { const n = document.getElementById(id); if (n) n.textContent = v; };
    set('mKpiTotal', pag.total);
    set('mKpiAvail', availCount);
    set('mKpiUnavail', unavailCount);

    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:30px;color:var(--text-muted);">No machinery found.</td></tr>';
    } else {
      tbody.innerHTML = rows.map((m) => {
        const isAvail = String(m.status || '').toLowerCase() === 'available';
        return `
          <tr>
            <td>
              <strong>${escapeHtml(m.name || 'Unnamed Machine')}</strong>
              <div style="font-size:11px;color:var(--text-muted);">${escapeHtml(m.model || m.description || '')}</div>
            </td>
            <td><span class="badge badge-blue">${escapeHtml(m.type || 'Machinery')}</span></td>
            <td>
              <div>${escapeHtml(m.owner?.name || 'Owner')}</div>
              <div style="font-size:11px;color:var(--text-muted);">${escapeHtml(m.owner?.phone || '')}</div>
            </td>
            <td><strong>₹${Number(m.pricePerHour || 0).toLocaleString('en-IN')}/hr</strong></td>
            <td style="font-size:12px;color:var(--text-muted);">${escapeHtml(m.owner?.village || m.location || '—')} · ${m._count?.bookings ?? 0} bookings</td>
            <td>${statusBadge(m.status || 'available')}</td>
            <td>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button class="btn btn-xs btn-secondary" onclick="window._editMachinery('${escapeHtml(m.id)}')">✏ Edit</button>
                <button class="btn btn-xs ${isAvail ? 'btn-amber' : 'btn-success'}" onclick="window._toggleMachineryStatus('${escapeHtml(m.id)}', '${isAvail ? 'unavailable' : 'available'}')">
                  ${isAvail ? 'Pause' : 'Enable'}
                </button>
                <button class="btn btn-xs btn-danger" onclick="window._deleteMachinery('${escapeHtml(m.id)}', '${escapeHtml((m.name || '').replace(/'/g, ''))}')">🗑</button>
              </div>
            </td>
          </tr>
        `;
      }).join('');
    }

    const pagEl = document.getElementById('machineryPagination');
    if (pagEl) {
      pagEl.innerHTML = `
        <span style="font-size:12px;color:var(--text-muted);">Page ${pag.page} of ${pag.totalPages} (${pag.total} machines)</span>
        <div style="display:flex;gap:8px;">
          <button class="btn btn-xs btn-secondary" ${pag.page <= 1 ? 'disabled' : ''} onclick="window._machineryPage(${pag.page - 1})">← Prev</button>
          <button class="btn btn-xs btn-secondary" ${pag.page >= pag.totalPages ? 'disabled' : ''} onclick="window._machineryPage(${pag.page + 1})">Next →</button>
        </div>
      `;
    }
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="7" style="color:var(--danger);text-align:center;padding:24px;">Error: ${escapeHtml(err.message)}</td></tr>`;
  }
}

async function fetchBookings() {
  const tbody = document.getElementById('bookingsBody');
  if (!tbody) return;
  try {
    const params = new URLSearchParams({ page: String(bPage), limit: String(LIMIT) });
    if (bFilters.search) params.set('search', bFilters.search);
    if (bFilters.status) params.set('status', bFilters.status);

    const res = await api.getMachineryBookings(`?${params.toString()}`);
    const rows = res.bookings || res.data || [];
    const pag = {
      page: res.pagination?.page || bPage,
      totalPages: res.pagination?.pages || res.pagination?.totalPages || 1,
      total: res.pagination?.total ?? rows.length,
    };

    const countEl = document.getElementById('bookingsCount');
    if (countEl) countEl.textContent = pag.total;
    const kpiBook = document.getElementById('mKpiBookings');
    if (kpiBook) kpiBook.textContent = pag.total;

    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:30px;color:var(--text-muted);">No rental bookings found.</td></tr>';
    } else {
      tbody.innerHTML = rows.map((b) => {
        const dt = b.createdAt ? new Date(b.createdAt).toLocaleDateString('en-IN') : '—';
        const dur = b.hours ? `${b.hours} hrs` : b.durationDays ? `${b.durationDays} day(s)` : '1 slot';
        return `
          <tr>
            <td><span class="mono" style="font-size:11px;color:var(--text-muted);">${escapeHtml(String(b.id || '').slice(-8))}</span></td>
            <td><strong>${escapeHtml(b.machinery?.name || 'Machinery')}</strong><div style="font-size:11px;color:var(--text-muted);">${escapeHtml(b.machinery?.owner?.name || '')}</div></td>
            <td>${escapeHtml(b.farmer?.name || b.renter?.name || 'Farmer')}</td>
            <td>${escapeHtml(dur)}</td>
            <td><strong style="color:var(--primary);">₹${Number(b.totalAmount || b.totalCost || b.amount || 0).toLocaleString('en-IN')}</strong></td>
            <td>${statusBadge(b.status)}</td>
            <td style="font-size:12px;color:var(--text-muted);">${escapeHtml(dt)}</td>
          </tr>
        `;
      }).join('');
    }

    const pagEl = document.getElementById('bookingsPagination');
    if (pagEl) {
      pagEl.innerHTML = `
        <span style="font-size:12px;color:var(--text-muted);">Page ${pag.page} of ${pag.totalPages} (${pag.total} bookings)</span>
        <div style="display:flex;gap:8px;">
          <button class="btn btn-xs btn-secondary" ${pag.page <= 1 ? 'disabled' : ''} onclick="window._bookingsPage(${pag.page - 1})">← Prev</button>
          <button class="btn btn-xs btn-secondary" ${pag.page >= pag.totalPages ? 'disabled' : ''} onclick="window._bookingsPage(${pag.page + 1})">Next →</button>
        </div>
      `;
    }
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="7" style="color:var(--danger);text-align:center;padding:24px;">Error: ${escapeHtml(err.message)}</td></tr>`;
  }
}

window._editMachinery = (id) => {
  const m = cachedMachinery.find((x) => String(x.id) === String(id));
  const modal = document.getElementById('editMachineryModal');
  if (!m || !modal) return;
  document.getElementById('editMachinerySubtitle').textContent = `Owner: ${m.owner?.name || 'Partner'} • ID ${String(m.id).slice(-8)}`;
  document.getElementById('editMachineryId').value = m.id;
  document.getElementById('editMachineryName').value = m.name || '';
  document.getElementById('editMachineryType').value = m.type || 'Tractor';
  document.getElementById('editMachineryRate').value = m.pricePerHour || 0;
  document.getElementById('editMachineryStatus').value = m.status || 'available';
  modal.classList.add('open');
};

window._toggleMachineryStatus = async (id, nextStatus) => {
  try {
    await api.updateMachinery(id, { status: nextStatus });
    if (window.showToast) window.showToast(`Machinery marked ${nextStatus}`);
    await fetchInventory();
  } catch (err) {
    if (window.showToast) window.showToast(err.message, 'error');
  }
};

window._deleteMachinery = async (id, name) => {
  if (!confirm(`Remove machinery "${name}" from platform?`)) return;
  try {
    await api.deleteMachinery(id);
    if (window.showToast) window.showToast('Machinery deleted');
    await fetchInventory();
  } catch (err) {
    if (window.showToast) window.showToast(err.message, 'error');
  }
};

window._machineryPage = (p) => { if (p >= 1) { mPage = p; fetchInventory(); } };
window._bookingsPage = (p) => { if (p >= 1) { bPage = p; fetchBookings(); } };

function exportMachineryCsv() {
  const rows = cachedMachinery || [];
  const header = ['ID', 'Name', 'Type', 'Owner', 'PricePerHour', 'Village', 'Status'];
  const lines = [header.join(',')];
  rows.forEach((m) => {
    lines.push([m.id, m.name, m.type, m.owner?.name || '', m.pricePerHour || 0, m.owner?.village || m.location || '', m.status || '']
      .map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','));
  });
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `dinasari_machinery_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
}
