import { api, escapeHtml } from '../api.js';

let allGroups = [];
let sortField = 'createdAt';
let sortOrder = 'desc';
let searchTerm = '';
let statusFilter = '';
let allExpanded = false;

export async function loadGroups(container) {
  if (!container) container = document.getElementById('page-groups');
  if (!container) return;

  container.innerHTML = `
    <div id="groupsKpis" class="kpi-strip" style="margin-bottom:18px;">
      <div class="stat-card"><div class="stat-label">Total Groups</div><div class="stat-value" id="gKpiTotal">—</div></div>
      <div class="stat-card"><div class="stat-label">Available Teams</div><div class="stat-value" id="gKpiAvail" style="color:var(--primary);">—</div></div>
      <div class="stat-card"><div class="stat-label">Active / Busy</div><div class="stat-value" id="gKpiBusy" style="color:var(--accent);">—</div></div>
      <div class="stat-card"><div class="stat-label">Total Enrolled Workers</div><div class="stat-value" id="gKpiMembers" style="color:var(--info);">—</div></div>
    </div>

    <div class="card">
      <div class="card-header" style="flex-wrap:wrap;gap:12px;">
        <div>
          <h3 style="margin:0;">Labour Groups &amp; Squads</h3>
          <span style="font-size:12px;color:var(--text-muted);">Click any group row to inspect roster members and leader phone</span>
        </div>
        <div class="filters-bar" style="margin:0;">
          <input id="groupSearch" class="search-input" type="search" placeholder="Search group or leader..." value="${escapeHtml(searchTerm)}" />
          <select id="groupStatusFilter" class="filter-select">
            <option value="">All Statuses</option>
            <option value="available">Available</option>
            <option value="busy">Busy / On Job</option>
            <option value="inactive">Inactive</option>
          </select>
          <button id="toggleAllGroupsBtn" class="btn btn-sm btn-secondary" type="button">Expand All</button>
        </div>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th style="width:36px;"></th>
              <th data-gsort="name" style="cursor:pointer;">Group Name</th>
              <th data-gsort="leader" style="cursor:pointer;">Leader</th>
              <th data-gsort="members" style="cursor:pointer;">Crew Size</th>
              <th>Primary Skill</th>
              <th>Status</th>
              <th data-gsort="createdAt" style="cursor:pointer;">Formed</th>
            </tr>
          </thead>
          <tbody id="groupsBody">
            <tr><td colspan="7" style="text-align:center;padding:30px;color:var(--text-muted);">Loading groups...</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('groupSearch')?.addEventListener('input', (e) => {
    searchTerm = e.target.value.trim().toLowerCase();
    renderGroupsTable();
  });
  document.getElementById('groupStatusFilter')?.addEventListener('change', (e) => {
    statusFilter = e.target.value.toLowerCase();
    renderGroupsTable();
  });
  document.getElementById('toggleAllGroupsBtn')?.addEventListener('click', () => {
    allExpanded = !allExpanded;
    const btn = document.getElementById('toggleAllGroupsBtn');
    if (btn) btn.textContent = allExpanded ? 'Collapse All' : 'Expand All';
    renderGroupsTable();
  });
  document.querySelectorAll('th[data-gsort]').forEach((th) => {
    th.onclick = () => {
      const f = th.dataset.gsort;
      if (sortField === f) sortOrder = sortOrder === 'asc' ? 'desc' : 'asc';
      else { sortField = f; sortOrder = 'asc'; }
      renderGroupsTable();
    };
  });

  try {
    const res = await api.getGroups();
    allGroups = res.groups || res.data || [];
    updateGroupKpis();
    renderGroupsTable();
  } catch (err) {
    const tbody = document.getElementById('groupsBody');
    if (tbody) tbody.innerHTML = `<tr><td colspan="7" style="color:var(--danger);text-align:center;padding:24px;">Error: ${escapeHtml(err.message)}</td></tr>`;
  }
}

function updateGroupKpis() {
  const total = allGroups.length;
  const avail = allGroups.filter((g) => String(g.status || 'available').toLowerCase() === 'available').length;
  const busy = allGroups.filter((g) => String(g.status || '').toLowerCase() === 'busy').length;
  const members = allGroups.reduce((acc, g) => acc + (Array.isArray(g.members) ? g.members.length : Number(g.memberCount || 0)), 0);

  const set = (id, v) => { const n = document.getElementById(id); if (n) n.textContent = v; };
  set('gKpiTotal', total);
  set('gKpiAvail', avail);
  set('gKpiBusy', busy);
  set('gKpiMembers', members);
}

function renderGroupsTable() {
  const tbody = document.getElementById('groupsBody');
  if (!tbody) return;

  let rows = allGroups.filter((g) => {
    const st = String(g.status || 'available').toLowerCase();
    if (statusFilter && st !== statusFilter) return false;
    if (searchTerm) {
      const hay = `${g.name || ''} ${g.leader?.name || ''} ${g.leader?.phone || ''} ${g.skills || ''}`.toLowerCase();
      if (!hay.includes(searchTerm)) return false;
    }
    return true;
  });

  rows.sort((a, b) => {
    let va, vb;
    if (sortField === 'name') { va = (a.name || '').toLowerCase(); vb = (b.name || '').toLowerCase(); }
    else if (sortField === 'leader') { va = (a.leader?.name || '').toLowerCase(); vb = (b.leader?.name || '').toLowerCase(); }
    else if (sortField === 'members') { va = a.members?.length || 0; vb = b.members?.length || 0; }
    else { va = new Date(a.createdAt || 0).getTime(); vb = new Date(b.createdAt || 0).getTime(); }
    if (va < vb) return sortOrder === 'asc' ? -1 : 1;
    if (va > vb) return sortOrder === 'asc' ? 1 : -1;
    return 0;
  });

  if (!rows.length) {
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:30px;color:var(--text-muted);">No labour groups match your criteria.</td></tr>';
    return;
  }

  tbody.innerHTML = rows.map((g, i) => {
    const members = Array.isArray(g.members) ? g.members : [];
    const st = String(g.status || 'available').toLowerCase();
    const badge = st === 'available'
      ? '<span class="badge badge-green">Available</span>'
      : st === 'busy'
        ? '<span class="badge badge-amber">Busy</span>'
        : `<span class="badge badge-gray">${escapeHtml(st)}</span>`;
    const dt = g.createdAt ? new Date(g.createdAt).toLocaleDateString('en-IN') : '—';

    return `
      <tr style="cursor:pointer;" onclick="window._toggleGroup(${i})">
        <td id="exp-${i}" style="text-align:center;color:var(--text-muted);font-size:12px;">${allExpanded ? '▼' : '▶'}</td>
        <td><strong>${escapeHtml(g.name || 'Unnamed Squad')}</strong></td>
        <td>
          <div>${escapeHtml(g.leader?.name || 'Leader')}</div>
          <div style="font-size:11px;color:var(--text-muted);">${escapeHtml(g.leader?.phone || '')}</div>
        </td>
        <td><span class="badge badge-blue">${members.length} members</span></td>
        <td style="font-size:12px;color:var(--text-muted);">${escapeHtml(Array.isArray(g.skills) ? g.skills.join(', ') : (g.skills || g.specialization || 'General Farm Work'))}</td>
        <td>${badge}</td>
        <td style="font-size:12px;color:var(--text-muted);">${escapeHtml(dt)}</td>
      </tr>
      <tr id="sub-${i}" style="display:${allExpanded ? 'table-row' : 'none'};background:rgba(255,255,255,0.02);">
        <td colspan="7" style="padding:12px 24px;">
          <div style="font-size:12px;font-weight:700;color:var(--text-muted);margin-bottom:8px;">Squad Roster (${members.length})</div>
          ${members.length
            ? `<div style="display:flex;flex-wrap:wrap;gap:8px;">
                ${members.map((m) => {
                  const u = m.worker || m.user || m;
                  return `<span class="badge badge-gray" style="padding:5px 10px;">👷 ${escapeHtml(u.name || 'Member')} ${u.phone ? `(${escapeHtml(u.phone)})` : ''}</span>`;
                }).join('')}
              </div>`
            : '<span style="font-size:12px;color:var(--text-muted);">No members attached yet.</span>'}
        </td>
      </tr>
    `;
  }).join('');
}

window._toggleGroup = (i) => {
  const sub = document.getElementById(`sub-${i}`);
  const exp = document.getElementById(`exp-${i}`);
  if (!sub || !exp) return;
  const open = sub.style.display === 'table-row';
  sub.style.display = open ? 'none' : 'table-row';
  exp.textContent = open ? '▶' : '▼';
};
