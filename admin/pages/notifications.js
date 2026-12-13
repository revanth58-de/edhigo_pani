import { api, escapeHtml } from '../api.js';

const BROADCAST_TEMPLATES = [
  {
    id: 'weather_alert',
    name: '🌧️ Monsoon / Field Safety Alert',
    category: 'alert',
    target: 'all',
    title: 'Weather Advisory: Heavy Rain Expected',
    body: 'Farmers and field workers are advised to reschedule outdoor spraying or harvesting in affected districts until conditions stabilize.',
  },
  {
    id: 'peak_demand',
    name: '🌾 Peak Harvest Worker Call',
    category: 'opportunity',
    target: 'worker',
    title: 'High Demand for Paddy & Harvesting Crews',
    body: 'Open jobs near you are offering priority rates this week. Toggle your status to Available in DINASARI to claim bookings immediately.',
  },
  {
    id: 'settlement_notice',
    name: '🏦 Payout Settlement Window',
    category: 'finance',
    target: 'all',
    title: 'Weekly Bank & UPI Settlement Update',
    body: 'Completed shift settlements are processed every evening. Please verify your UPI ID inside Profile Settings to prevent payout delays.',
  },
  {
    id: 'maintenance',
    name: '🔧 Scheduled App Upgrade',
    category: 'system',
    target: 'all',
    title: 'Scheduled Maintenance Notice',
    body: 'DINASARI services will undergo a brief 15-minute upgrade tonight at 11:30 PM IST. Active attendance logs will remain unaffected.',
  },
];

export async function loadNotifications(container) {
  if (!container) container = document.getElementById('page-notifications') || document.getElementById('pageContent');
  if (!container) return;

  container.innerHTML = `
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(360px,1fr));gap:20px;margin-bottom:20px;align-items:stretch;">
      <div class="card" style="display:flex;flex-direction:column;">
        <div class="card-header">
          <div>
            <h3>Audience Reach Overview</h3>
            <span class="card-sub">Live push &amp; in-app delivery audience</span>
          </div>
          <span class="badge badge-green">Expo + Socket Ready</span>
        </div>
        <div class="card-body" style="flex:1;display:flex;flex-direction:column;justify-content:space-between;">
          <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:12px;">
            <div class="stat-card" style="padding:14px 16px;">
              <div class="stat-label">Farmers</div>
              <div class="stat-value" id="statFarmers" style="color:var(--primary);font-size:26px;">—</div>
            </div>
            <div class="stat-card" style="padding:14px 16px;">
              <div class="stat-label">Workers</div>
              <div class="stat-value" id="statWorkers" style="color:var(--info);font-size:26px;">—</div>
            </div>
            <div class="stat-card" style="padding:14px 16px;">
              <div class="stat-label">Group Leaders</div>
              <div class="stat-value" id="statLeaders" style="color:var(--accent);font-size:26px;">—</div>
            </div>
            <div class="stat-card" style="padding:14px 16px;">
              <div class="stat-label">Total Reach</div>
              <div class="stat-value" id="statTotal" style="font-size:26px;">—</div>
            </div>
          </div>

          <div style="margin-top:18px;">
            <div style="font-size:11px;font-weight:800;color:var(--text-muted);text-transform:uppercase;letter-spacing:.8px;margin-bottom:10px;">
              Quick Broadcast Templates
            </div>
            <div id="templateList" style="display:flex;flex-direction:column;gap:8px;"></div>
          </div>
        </div>
      </div>

      <div class="card" style="display:flex;flex-direction:column;">
        <div class="card-header">
          <div>
            <h3>Compose Broadcast Dispatch</h3>
            <span class="card-sub">Sends in-app notification, live Socket event &amp; Expo Push</span>
          </div>
        </div>
        <div class="card-body" style="flex:1;display:flex;flex-direction:column;justify-content:space-between;">
          <div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:14px;">
              <div>
                <label class="form-label" style="margin-bottom:6px;">Target Audience</label>
                <select id="broadcastTarget" class="filter-select" style="width:100%;">
                  <option value="all">All Platform Users</option>
                  <option value="farmer">Farmers Only</option>
                  <option value="worker">Workers Only</option>
                  <option value="leader">Group Leaders Only</option>
                </select>
              </div>
              <div>
                <label class="form-label" style="margin-bottom:6px;">Category</label>
                <select id="broadcastCategory" class="filter-select" style="width:100%;">
                  <option value="general">General Announcement</option>
                  <option value="alert">Urgent / Weather Alert</option>
                  <option value="opportunity">Job Demand</option>
                  <option value="finance">Payments &amp; Settlements</option>
                  <option value="system">System Maintenance</option>
                </select>
              </div>
            </div>

            <div style="margin-bottom:14px;">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                <label class="form-label" style="margin:0;">Notification Title</label>
                <span id="titleCharCount" style="font-size:11px;color:var(--text-muted);">0 / 80</span>
              </div>
              <input id="broadcastTitle" class="search-input" type="text" maxlength="80" placeholder="Enter concise headline..." style="width:100%;" />
            </div>

            <div style="margin-bottom:16px;">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                <label class="form-label" style="margin:0;">Message Body</label>
                <span id="bodyCharCount" style="font-size:11px;color:var(--text-muted);">0 / 280</span>
              </div>
              <textarea id="broadcastBody" class="search-input" rows="5" maxlength="280" placeholder="Write the notification message..." style="width:100%;resize:vertical;font-family:inherit;"></textarea>
            </div>
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding-top:10px;border-top:1px solid var(--glass-border);">
            <span id="broadcastResult" style="font-size:12.5px;"></span>
            <button id="sendBroadcastBtn" class="btn btn-primary" type="button">🚀 Send Broadcast Now</button>
          </div>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h3 style="margin:0;">Recent Broadcast History</h3>
          <span style="font-size:12px;color:var(--text-muted);">Audit trail of previous platform-wide notifications</span>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Sent At</th>
              <th>Recipient</th>
              <th>Title</th>
              <th>Message</th>
              <th>Category</th>
            </tr>
          </thead>
          <tbody id="broadcastHistory">
            <tr><td colspan="5" style="text-align:center;padding:24px;color:var(--text-muted);">Loading broadcast history...</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  `;

  renderTemplates();
  bindNotificationEvents();
  await Promise.all([loadReachStats(), loadBroadcastHistory()]);
}

function renderTemplates() {
  const list = document.getElementById('templateList');
  if (!list) return;
  list.innerHTML = BROADCAST_TEMPLATES.map((t) => `
    <button type="button" data-tpl="${escapeHtml(t.id)}" class="btn btn-secondary" style="justify-content:space-between;text-align:left;padding:10px 12px;width:100%;">
      <span>${escapeHtml(t.name)}</span>
      <span class="badge badge-gray" style="font-size:10px;">${escapeHtml(t.target)}</span>
    </button>
  `).join('');

  list.querySelectorAll('button[data-tpl]').forEach((btn) => {
    btn.onclick = () => {
      const tpl = BROADCAST_TEMPLATES.find((x) => x.id === btn.dataset.tpl);
      if (!tpl) return;
      list.querySelectorAll('button[data-tpl]').forEach((b) => b?.classList?.remove('btn-primary'));
      btn?.classList?.add('btn-primary');
      const targetEl = document.getElementById('broadcastTarget');
      const catEl = document.getElementById('broadcastCategory');
      const titleEl = document.getElementById('broadcastTitle');
      const bodyEl = document.getElementById('broadcastBody');
      if (targetEl) targetEl.value = tpl.target;
      if (catEl) catEl.value = tpl.category;
      if (titleEl) titleEl.value = tpl.title;
      if (bodyEl) bodyEl.value = tpl.body;
      updateCharCounters();
    };
  });
}

function updateCharCounters() {
  const titleEl = document.getElementById('broadcastTitle');
  const bodyEl = document.getElementById('broadcastBody');
  const tCount = document.getElementById('titleCharCount');
  const bCount = document.getElementById('bodyCharCount');
  if (tCount && titleEl) tCount.textContent = `${(titleEl.value || '').length} / 80`;
  if (bCount && bodyEl) bCount.textContent = `${(bodyEl.value || '').length} / 280`;
}

function bindNotificationEvents() {
  document.getElementById('broadcastTitle')?.addEventListener('input', updateCharCounters);
  document.getElementById('broadcastBody')?.addEventListener('input', updateCharCounters);

  const sendBtn = document.getElementById('sendBroadcastBtn');
  if (sendBtn) {
    sendBtn.onclick = async () => {
      const targetRole = document.getElementById('broadcastTarget')?.value || 'all';
      const category = document.getElementById('broadcastCategory')?.value || 'general';
      const title = document.getElementById('broadcastTitle')?.value?.trim() || '';
      const body = document.getElementById('broadcastBody')?.value?.trim() || '';
      const resultEl = document.getElementById('broadcastResult');

      if (!title || !body) {
        if (resultEl) resultEl.innerHTML = '<span style="color:var(--danger);">Title and message body are required.</span>';
        return;
      }

      sendBtn.disabled = true;
      try {
        const res = await api.sendBroadcast({ targetRole, category, title, body });
        const sent = res.recipientCount ?? res.sentCount ?? res.count ?? 'all matching';
        if (resultEl) {
          resultEl.innerHTML = `<span style="color:var(--primary);">✅ Dispatched to ${escapeHtml(String(sent))} recipients!</span>`;
        }
        await loadBroadcastHistory();
      } catch (err) {
        if (resultEl) resultEl.innerHTML = `<span style="color:var(--danger);">❌ ${escapeHtml(err.message)}</span>`;
      } finally {
        sendBtn.disabled = false;
      }
    };
  }
}

async function loadReachStats() {
  try {
    const res = await api.getStats();
    const data = res.data || res || {};
    const byRole = data.users?.byRole || data.byRole || {};
    const farmers = byRole.farmer ?? data.farmers ?? 0;
    const workers = byRole.worker ?? data.workers ?? 0;
    const leaders = byRole.leader ?? data.leaders ?? 0;
    const total = data.users?.total ?? data.totalUsers ?? (farmers + workers + leaders);

    const fEl = document.getElementById('statFarmers');
    const wEl = document.getElementById('statWorkers');
    const lEl = document.getElementById('statLeaders');
    const tEl = document.getElementById('statTotal');
    if (fEl) fEl.textContent = farmers;
    if (wEl) wEl.textContent = workers;
    if (lEl) lEl.textContent = leaders;
    if (tEl) tEl.textContent = total;
  } catch { /* keep placeholders */ }
}

async function loadBroadcastHistory() {
  const tbody = document.getElementById('broadcastHistory');
  if (!tbody) return;
  try {
    const res = await api.getNotifications();
    const rows = res.notifications || res.data || [];
    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:24px;color:var(--text-muted);">No broadcasts dispatched yet.</td></tr>';
      return;
    }
    tbody.innerHTML = rows.map((n) => {
      const dt = n.createdAt ? new Date(n.createdAt).toLocaleString('en-IN') : '—';
      const msg = n.body || n.message || '';
      const who = n.user?.name || n.targetRole || n.role || 'ALL';
      return `
        <tr>
          <td style="font-size:12px;color:var(--text-muted);">${escapeHtml(dt)}</td>
          <td><span class="badge badge-blue">${escapeHtml(who)}</span></td>
          <td><strong>${escapeHtml(n.title || 'Notification')}</strong></td>
          <td style="max-width:300px;white-space:normal;font-size:12.5px;color:var(--text-muted);">${escapeHtml(msg)}</td>
          <td><span class="badge badge-gray">${escapeHtml(n.type || n.category || 'general')}</span></td>
        </tr>
      `;
    }).join('');
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="5" style="color:var(--danger);text-align:center;padding:20px;">Error: ${escapeHtml(err.message)}</td></tr>`;
  }
}
