import { api, escapeHtml } from '../api.js';
import { initials, avatarColor } from './stats.js';

let allUsers = [];
let page = 1;
let totalEntries = 0;
let totalPages = 1;
const PER_PAGE = 8;
let sortField = 'name';
let sortOrder = 'asc';
let searchTimer = null;

export async function loadUsers() {
  const el = document.getElementById('page-users');
  const pre = window.__adminPreFilter || {};
  window.__adminPreFilter = null;

  el.innerHTML = `
    <!-- Clickable Role Summary Strip -->
    <div class="kpi-strip" id="userRoleStrip" style="margin-bottom:18px">
      <div class="stat-card clickable" data-role-card="" style="padding:16px 18px">
        <div class="stat-label">All Participants</div>
        <div class="stat-value" style="font-size:26px" id="uKpiTotal">—</div>
      </div>
      <div class="stat-card clickable" data-role-card="farmer" style="padding:16px 18px">
        <div class="stat-label">🌾 Farmers</div>
        <div class="stat-value" style="font-size:26px;color:#38bdf8" id="uKpiFarmers">—</div>
      </div>
      <div class="stat-card clickable" data-role-card="worker" style="padding:16px 18px">
        <div class="stat-label">👷 Workers</div>
        <div class="stat-value" style="font-size:26px;color:var(--primary-dark)" id="uKpiWorkers">—</div>
      </div>
      <div class="stat-card clickable" data-role-card="leader" style="padding:16px 18px">
        <div class="stat-label">👑 Group Leaders</div>
        <div class="stat-value" style="font-size:26px;color:#c4b5fd" id="uKpiLeaders">—</div>
      </div>
      <div class="stat-card clickable" data-role-card="machinery" style="padding:16px 18px">
        <div class="stat-label">🚜 Machinery Owners</div>
        <div class="stat-value" style="font-size:26px;color:var(--accent)" id="uKpiMachinery">—</div>
      </div>
    </div>

    <div class="card">
      <div class="card-header" style="flex-wrap:wrap;gap:12px">
        <div>
          <h3>Platform Directory</h3>
          <span class="card-sub">Inspect profiles, filter by role or status &amp; manage access</span>
        </div>
        <div class="filters-bar" style="margin:0">
          <div class="search-box" style="min-width:230px">
            <span class="search-icon">🔍</span>
            <input type="text" id="userSearch" placeholder="Search name, phone or village..." />
          </div>
          <select class="filter-select" id="userRoleFilter">
            <option value="">👤 Role: All</option>
            <option value="farmer">🌾 Farmer</option>
            <option value="worker">👷 Worker</option>
            <option value="leader">👑 Leader</option>
            <option value="machinery">🚜 Machinery</option>
          </select>
          <select class="filter-select" id="userStatusFilter">
            <option value="">⚡ Status: Any</option>
            <option value="active">Active (Not Suspended)</option>
            <option value="available">Available / Online</option>
            <option value="offline">Offline</option>
            <option value="working">Working</option>
            <option value="suspended">Suspended</option>
          </select>
          <button class="btn btn-sm btn-secondary" id="exportUsersCsvBtn">📥 Export CSV</button>
        </div>
      </div>
      <div id="activeFilters" class="active-filters" style="padding:10px 20px 0;margin-bottom:0"></div>
      <div class="table-wrap">
        <table>
          <thead><tr>
            <th class="sort-header" data-sort="name">User <span id="sort-name-icon">↕</span></th>
            <th class="sort-header" data-sort="role">Role <span id="sort-role-icon">↕</span></th>
            <th class="sort-header" data-sort="village">Village <span id="sort-village-icon">↕</span></th>
            <th class="sort-header" data-sort="status">Status <span id="sort-status-icon">↕</span></th>
            <th class="sort-header" data-sort="rating">Rating <span id="sort-rating-icon">↕</span></th>
            <th>Activity</th>
            <th>Actions</th>
          </tr></thead>
          <tbody id="usersBody"><tr><td colspan="7" class="table-loading"><div class="spinner"></div></td></tr></tbody>
        </table>
      </div>
      <div class="pagination" id="usersPagination" style="display:none"></div>
    </div>`;

  if (pre.role) el.querySelector('#userRoleFilter').value = pre.role;
  if (pre.status) el.querySelector('#userStatusFilter').value = pre.status;

  el.querySelectorAll('[data-role-card]').forEach(card => {
    card.addEventListener('click', () => {
      el.querySelector('#userRoleFilter').value = card.dataset.roleCard;
      page = 1;
      fetchAndRenderUsers();
    });
  });

  el.querySelector('#userSearch').addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { page = 1; fetchAndRenderUsers(); }, 250);
  });
  el.querySelector('#userRoleFilter').addEventListener('change', () => { page = 1; fetchAndRenderUsers(); });
  el.querySelector('#userStatusFilter').addEventListener('change', () => { page = 1; fetchAndRenderUsers(); });
  el.querySelector('#exportUsersCsvBtn').addEventListener('click', exportUsersCsv);

  el.querySelectorAll('.sort-header').forEach(header => {
    header.addEventListener('click', () => {
      const field = header.dataset.sort;
      if (sortField === field) sortOrder = sortOrder === 'asc' ? 'desc' : 'asc';
      else { sortField = field; sortOrder = 'asc'; }
      renderUsers();
    });
  });

  api.getStats().then(s => {
    const byRole = s.users?.byRole || {};
    const set = (id, v) => { const n = document.getElementById(id); if (n) n.textContent = v; };
    set('uKpiTotal', s.users?.total ?? 0);
    set('uKpiFarmers', byRole.farmer ?? 0);
    set('uKpiWorkers', byRole.worker ?? 0);
    set('uKpiLeaders', byRole.leader ?? 0);
    set('uKpiMachinery', byRole.machinery ?? 0);
  }).catch(() => {});

  await fetchAndRenderUsers();
}

async function fetchAndRenderUsers() {
  const search = document.getElementById('userSearch')?.value.trim() || '';
  const role   = document.getElementById('userRoleFilter')?.value || '';
  const status = document.getElementById('userStatusFilter')?.value || '';

  document.querySelectorAll('[data-role-card]').forEach(c => {
    c.classList.toggle('active-kpi', c.dataset.roleCard === role);
  });

  const params = new URLSearchParams();
  params.set('page', String(page));
  params.set('limit', String(PER_PAGE));
  if (role) params.set('role', role);
  if (status) params.set('status', status);
  if (search) params.set('search', search);

  try {
    const data = await api.getUsers(`?${params.toString()}`);
    allUsers = data.users || [];
    totalEntries = data.total ?? allUsers.length;
    totalPages = data.pages ?? (Math.ceil(totalEntries / PER_PAGE) || 1);
    renderUsers();
  } catch (e) {
    document.getElementById('usersBody').innerHTML = `<tr><td colspan="7" class="table-empty">❌ ${escapeHtml(e.message)}</td></tr>`;
  }
}

function renderUsers() {
  const role   = document.getElementById('userRoleFilter')?.value || '';
  const status = document.getElementById('userStatusFilter')?.value || '';

  const chips = [];
  if (role)   chips.push(`<div class="filter-chip" onclick="document.getElementById('userRoleFilter').value='';document.getElementById('userRoleFilter').dispatchEvent(new Event('change'))">Role: ${escapeHtml(role)} ✕</div>`);
  if (status) chips.push(`<div class="filter-chip" onclick="document.getElementById('userStatusFilter').value='';document.getElementById('userStatusFilter').dispatchEvent(new Event('change'))">Status: ${escapeHtml(status)} ✕</div>`);
  if (chips.length) chips.push(`<div class="filter-chip" style="background:transparent;border-color:transparent;color:var(--text-muted)" onclick="document.getElementById('userRoleFilter').value='';document.getElementById('userStatusFilter').value='';document.getElementById('userSearch').value='';window.renderUsersProxy()">Clear all</div>`);
  document.getElementById('activeFilters').innerHTML = chips.join('');

  const sorted = [...allUsers].sort((a, b) => {
    let valA = sortField === 'rating' ? (a.ratingAvg || 0) : (a[sortField] || '');
    let valB = sortField === 'rating' ? (b.ratingAvg || 0) : (b[sortField] || '');
    if (typeof valA === 'string') return sortOrder === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
    return sortOrder === 'asc' ? valA - valB : valB - valA;
  });

  setTimeout(() => {
    document.querySelectorAll('.sort-header span').forEach(span => { span.textContent = '↕'; span.style.color = 'var(--text-dim)'; });
    const activeIcon = document.getElementById(`sort-${sortField}-icon`);
    if (activeIcon) { activeIcon.textContent = sortOrder === 'asc' ? '↑' : '↓'; activeIcon.style.color = 'var(--primary-dark)'; }
  }, 0);

  const roleBadge = r => r === 'farmer' ? 'badge-blue' : r === 'leader' ? 'badge-purple' : 'badge-yellow';
  const statusBadge = s => {
    if (s === 'available' || s === 'online' || s === 'active') return 'badge-green';
    if (s === 'working' || s === 'on_break' || s === 'busy') return 'badge-yellow';
    if (s === 'suspended') return 'badge-red';
    return 'badge-gray';
  };

  document.getElementById('usersBody').innerHTML = sorted.map(u => {
    const isSuspended = u.status === 'suspended';
    return `
    <tr style="${isSuspended ? 'opacity:0.65' : ''}">
      <td>
        <div class="user-cell">
          <div class="avatar" style="background:${avatarColor(u.name || '')}">${isSuspended ? '🚫' : initials(u.name || '')}</div>
          <div>
            <div class="user-cell-name" style="cursor:pointer;text-decoration:underline" onclick="window._inspectUser('${u.id}')">${escapeHtml(u.name) || '—'}</div>
            <div class="user-cell-id">${escapeHtml(u.phone)} · #${u.id.slice(-4).toUpperCase()}</div>
          </div>
        </div>
      </td>
      <td><span class="badge ${roleBadge(u.role)}">${escapeHtml(u.role)}</span></td>
      <td style="color:var(--text-muted)">📍 ${escapeHtml(u.village) || '—'}</td>
      <td><span class="badge ${statusBadge(u.status)}">${escapeHtml(u.status || 'offline')}</span></td>
      <td style="color:var(--warning);font-weight:700">★ ${u.ratingAvg ? Number(u.ratingAvg).toFixed(1) : '—'}${u.ratingCount ? ` <span style="color:var(--text-muted);font-weight:500">(${u.ratingCount})</span>` : ''}</td>
      <td style="font-size:12px;color:var(--text-muted)">${u._count?.jobsPosted || 0} posted · ${u._count?.attendances || 0} shifts</td>
      <td>
        <div class="actions">
          <button class="btn btn-outline btn-xs" onclick="window._inspectUser('${u.id}')">👁 View</button>
          <button class="btn btn-outline btn-xs" onclick="window._editUser('${u.id}')">✏ Edit</button>
          <button class="btn btn-xs ${isSuspended ? 'btn-success' : 'btn-danger'}"
            onclick="window._toggleSuspend('${u.id}','${(u.name || '').replace(/'/g, "\\'")}',${isSuspended})"
          >${isSuspended ? '✓ Reinstate' : '⛔ Suspend'}</button>
        </div>
      </td>
    </tr>`;
  }).join('') || `<tr><td colspan="7" class="table-empty">No users found.</td></tr>`;

  const pag = document.getElementById('usersPagination');
  if (totalPages > 1) {
    pag.style.display = 'flex';
    const btns = [];
    btns.push(`<button class="page-btn" onclick="window._usersPage(${page - 1})" ${page <= 1 ? 'disabled' : ''}>‹</button>`);
    const range = new Set([1, totalPages, page, page - 1, page + 1].filter(p => p >= 1 && p <= totalPages));
    let prev = 0;
    [...range].sort((a, b) => a - b).forEach(p => {
      if (prev && p - prev > 1) btns.push(`<span class="page-btn" style="pointer-events:none">…</span>`);
      btns.push(`<button class="page-btn ${p === page ? 'active' : ''}" onclick="window._usersPage(${p})">${p}</button>`);
      prev = p;
    });
    btns.push(`<button class="page-btn" onclick="window._usersPage(${page + 1})" ${page >= totalPages ? 'disabled' : ''}>›</button>`);
    pag.innerHTML = `<div class="pagination-info">Showing ${(page - 1) * PER_PAGE + 1}–${Math.min(page * PER_PAGE, totalEntries)} of ${totalEntries} users</div><div class="pagination-btns">${btns.join('')}</div>`;
  } else {
    pag.style.display = totalEntries > 0 ? 'flex' : 'none';
    pag.innerHTML = `<div class="pagination-info">Showing ${totalEntries} user${totalEntries !== 1 ? 's' : ''}</div><div></div>`;
  }
}

window._usersPage = (p) => { page = p; fetchAndRenderUsers(); };
window.renderUsersProxy = () => { page = 1; fetchAndRenderUsers(); };

window._editUser = async (id) => {
  let u = allUsers.find(user => user.id === id);
  if (!u) { try { u = (await api.getUserById(id)).user; } catch (_) {} }
  if (!u) return;
  document.getElementById('editUserSubtitle').textContent = `${u.phone} · ID ${u.id}`;
  document.getElementById('editUserName').value = u.name || '';
  document.getElementById('editUserRole').value = u.role || 'worker';
  document.getElementById('editUserStatus').value = u.status || 'offline';
  document.getElementById('editUserVillage').value = u.village || '';
  document.getElementById('editUserModal').classList.add('open');

  document.getElementById('editUserSave').onclick = async () => {
    try {
      await api.updateUser(id, {
        name: document.getElementById('editUserName').value,
        role: document.getElementById('editUserRole').value,
        status: document.getElementById('editUserStatus').value,
        village: document.getElementById('editUserVillage').value,
      });
      document.getElementById('editUserModal').classList.remove('open');
      window.showToast('User updated');
      await fetchAndRenderUsers();
    } catch (e) { window.showToast(e.message, 'error'); }
  };
};

window._toggleSuspend = async (id, name, isSuspended) => {
  if (!confirm(`${isSuspended ? 'Reinstate' : 'Suspend'} "${name}"?`)) return;
  try {
    await api.suspendUser(id, !isSuspended);
    window.showToast(isSuspended ? 'User reinstated' : 'User suspended');
    await fetchAndRenderUsers();
  } catch (e) { window.showToast(e.message, 'error'); }
};

async function exportUsersCsv() {
  try {
    const data = await api.getUsers('?limit=100&page=1');
    let list = data.users || [];
    for (let p = 2; p <= (data.pages || 1) && p <= 10; p++) {
      const next = await api.getUsers(`?limit=100&page=${p}`);
      list = list.concat(next.users || []);
    }
    const rows = [['ID', 'Name', 'Phone', 'Role', 'Status', 'Village', 'Rating']];
    list.forEach(u => rows.push([
      `"${u.id}"`, `"${(u.name || '').replace(/"/g, '""')}"`, `"${u.phone || ''}"`,
      `"${u.role || ''}"`, `"${u.status || 'offline'}"`, `"${(u.village || '').replace(/"/g, '""')}"`,
      u.ratingAvg ? Number(u.ratingAvg).toFixed(1) : ''
    ]));
    const csv = rows.map(r => r.join(',')).join('\n');
    const a = document.createElement('a');
    a.href = `data:text/csv,${encodeURIComponent(csv)}`;
    a.download = `users_${Date.now()}.csv`;
    a.click();
    window.showToast(`Exported ${list.length} users`);
  } catch (e) { window.showToast(e.message, 'error'); }
}
