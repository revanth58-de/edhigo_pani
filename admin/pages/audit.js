import { api, escapeHtml } from '../api.js';

let allLogs = [];
let searchTerm = '';
let actionCategory = '';

function actionBadge(action) {
  const a = String(action || '').toUpperCase();
  if (a.includes('SUSPEND') || a.includes('DELETE') || a.includes('BAN')) return `<span class="badge badge-red">${escapeHtml(a)}</span>`;
  if (a.includes('SETTLE') || a.includes('PAY') || a.includes('CREATE')) return `<span class="badge badge-green">${escapeHtml(a)}</span>`;
  if (a.includes('DISPUTE') || a.includes('UPDATE') || a.includes('SETTINGS')) return `<span class="badge badge-amber">${escapeHtml(a)}</span>`;
  if (a.includes('BROADCAST') || a.includes('NOTIFY')) return `<span class="badge badge-purple">${escapeHtml(a)}</span>`;
  return `<span class="badge badge-blue">${escapeHtml(a || 'EVENT')}</span>`;
}

export async function loadAudit(container) {
  if (!container) container = document.getElementById('page-audit');
  if (!container) return;

  container.innerHTML = `
    <div id="auditKpis" class="kpi-strip" style="margin-bottom:18px;">
      <div class="stat-card"><div class="stat-label">Total Audit Events</div><div class="stat-value" id="auKpiTotal">—</div></div>
      <div class="stat-card"><div class="stat-label">User &amp; Security Actions</div><div class="stat-value" id="auKpiUser" style="color:var(--danger);">—</div></div>
      <div class="stat-card"><div class="stat-label">Financial / Settlements</div><div class="stat-value" id="auKpiPay" style="color:var(--primary);">—</div></div>
      <div class="stat-card"><div class="stat-label">Config &amp; Broadcasts</div><div class="stat-value" id="auKpiCfg" style="color:var(--info);">—</div></div>
    </div>

    <div class="card">
      <div class="card-header" style="flex-wrap:wrap;gap:12px;">
        <div>
          <h3 style="margin:0;">Immutable Admin Audit Trail</h3>
          <span style="font-size:12px;color:var(--text-muted);">Chronological accountability log for every admin action</span>
        </div>
        <div class="filters-bar" style="margin:0;">
          <input id="auditSearch" class="search-input" type="search" placeholder="Search admin, action, target ID..." value="${escapeHtml(searchTerm)}" />
          <select id="auditCategoryFilter" class="filter-select">
            <option value="">All Action Types</option>
            <option value="USER">User Actions</option>
            <option value="SETTLE">Settlements &amp; Payments</option>
            <option value="DISPUTE">Disputes</option>
            <option value="SETTINGS">Settings</option>
            <option value="BROADCAST">Broadcasts</option>
          </select>
          <button id="exportAuditCsvBtn" class="btn btn-sm btn-secondary" type="button">📥 Export CSV</button>
        </div>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Timestamp</th>
              <th>Actor / Admin</th>
              <th>Action</th>
              <th>Target ID</th>
              <th>Payload / Details</th>
            </tr>
          </thead>
          <tbody id="auditBody">
            <tr><td colspan="5" style="text-align:center;padding:30px;color:var(--text-muted);">Loading audit logs...</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('auditSearch')?.addEventListener('input', (e) => {
    searchTerm = e.target.value.trim().toLowerCase();
    renderAuditTable();
  });
  document.getElementById('auditCategoryFilter')?.addEventListener('change', (e) => {
    actionCategory = e.target.value.toUpperCase();
    renderAuditTable();
  });
  document.getElementById('exportAuditCsvBtn')?.addEventListener('click', exportAuditCsv);

  try {
    const res = await api.getAuditLogs();
    allLogs = res.logs || res.data || [];
    updateAuditKpis();
    renderAuditTable();
  } catch (err) {
    const tbody = document.getElementById('auditBody');
    if (tbody) tbody.innerHTML = `<tr><td colspan="5" style="color:var(--danger);text-align:center;padding:24px;">Error: ${escapeHtml(err.message)}</td></tr>`;
  }
}

export const loadAuditLogs = loadAudit;

function updateAuditKpis() {
  const total = allLogs.length;
  const userActs = allLogs.filter((l) => /USER|SUSPEND|BAN|DELETE/i.test(l.action || '')).length;
  const payActs = allLogs.filter((l) => /SETTLE|PAY|FEE/i.test(l.action || '')).length;
  const cfgActs = allLogs.filter((l) => /SETTING|BROADCAST|DISPUTE/i.test(l.action || '')).length;

  const set = (id, v) => { const n = document.getElementById(id); if (n) n.textContent = v; };
  set('auKpiTotal', total);
  set('auKpiUser', userActs);
  set('auKpiPay', payActs);
  set('auKpiCfg', cfgActs);
}

function renderAuditTable() {
  const tbody = document.getElementById('auditBody');
  if (!tbody) return;

  const rows = allLogs.filter((log) => {
    const act = String(log.action || '').toUpperCase();
    if (actionCategory && !act.includes(actionCategory)) return false;
    if (searchTerm) {
      const detailsText = typeof log.details === 'object' ? JSON.stringify(log.details) : String(log.details || '');
      const hay = `${log.admin?.name || log.adminId || ''} ${act} ${log.targetId || ''} ${detailsText}`.toLowerCase();
      if (!hay.includes(searchTerm)) return false;
    }
    return true;
  });

  if (!rows.length) {
    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:30px;color:var(--text-muted);">No audit records match your filters.</td></tr>';
    return;
  }

  tbody.innerHTML = rows.map((log) => {
    const dt = log.createdAt ? new Date(log.createdAt).toLocaleString('en-IN') : '—';
    const actor = log.admin?.name || log.adminRole || log.adminId || 'System Admin';
    const details = typeof log.details === 'object' && log.details !== null
      ? JSON.stringify(log.details)
      : String(log.details || '—');
    return `
      <tr>
        <td style="font-size:12px;color:var(--text-muted);white-space:nowrap;">${escapeHtml(dt)}</td>
        <td><strong>${escapeHtml(actor)}</strong></td>
        <td>${actionBadge(log.action)}</td>
        <td style="max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escapeHtml(log.targetId || '')}"><span class="mono" style="font-size:11px;color:var(--text-muted);">${escapeHtml(log.targetId || '—')}</span></td>
        <td style="max-width:320px;white-space:normal;word-break:break-word;font-size:12px;color:var(--text-muted);">${escapeHtml(details)}</td>
      </tr>
    `;
  }).join('');
}

function exportAuditCsv() {
  const header = ['Timestamp', 'Admin', 'Action', 'TargetID', 'Details'];
  const lines = [header.join(',')];
  allLogs.forEach((l) => {
    const d = typeof l.details === 'object' && l.details !== null ? JSON.stringify(l.details) : String(l.details || '');
    lines.push([l.createdAt || '', l.admin?.name || l.adminId || '', l.action || '', l.targetId || '', d]
      .map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','));
  });
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `dinasari_audit_logs_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
}
