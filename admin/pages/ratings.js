import { api, escapeHtml } from '../api.js';

let allRatings = [];
let starFilter = '';
let searchTerm = '';

function renderStars(score) {
  const n = Math.max(0, Math.min(5, Math.round(Number(score) || 0)));
  return `<span style="color:var(--accent);letter-spacing:1px;">${'★'.repeat(n)}${'☆'.repeat(5 - n)}</span> <span class="mono" style="font-size:11px;color:var(--text-muted);">(${Number(score || 0).toFixed(1)})</span>`;
}

export async function loadRatings(container) {
  if (!container) container = document.getElementById('page-ratings');
  if (!container) return;

  container.innerHTML = `
    <div id="ratingsKpis" class="kpi-strip" style="margin-bottom:18px;">
      <div class="stat-card"><div class="stat-label">Total Reviews</div><div class="stat-value" id="rKpiTotal">—</div></div>
      <div class="stat-card"><div class="stat-label">Platform Avg Rating</div><div class="stat-value" id="rKpiAvg" style="color:var(--accent);">—</div></div>
      <div class="stat-card"><div class="stat-label">5-Star Reviews</div><div class="stat-value" id="rKpiFive" style="color:var(--primary);">—</div></div>
      <div class="stat-card"><div class="stat-label">Low Alerts (≤2★)</div><div class="stat-value" id="rKpiLow" style="color:var(--danger);">—</div></div>
    </div>

    <div class="card" style="margin-bottom:18px;padding:16px 20px;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px;">
        <span style="font-size:13px;font-weight:700;color:var(--text);">Star Distribution Breakdown</span>
        <span id="ratingDistLegend" style="font-size:12px;color:var(--text-muted);">Loading...</span>
      </div>
      <div id="ratingDistBar" class="dist-bar"></div>
    </div>

    <div class="card">
      <div class="card-header" style="flex-wrap:wrap;gap:12px;">
        <div>
          <h3 style="margin:0;">Ratings &amp; Feedback Ledger</h3>
          <span style="font-size:12px;color:var(--text-muted);">Post-job and machinery rental quality evaluations</span>
        </div>
        <div class="filters-bar" style="margin:0;">
          <input id="ratingSearch" class="search-input" type="search" placeholder="Search reviewer, recipient, comment..." value="${escapeHtml(searchTerm)}" />
          <select id="ratingStarFilter" class="filter-select">
            <option value="">All Star Ratings</option>
            <option value="5">5 Stars</option>
            <option value="4">4 Stars</option>
            <option value="3">3 Stars</option>
            <option value="2">2 Stars</option>
            <option value="1">1 Star</option>
          </select>
        </div>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>From</th>
              <th>To</th>
              <th>Context (Job / Booking)</th>
              <th>Rating</th>
              <th>Feedback</th>
              <th>Date</th>
            </tr>
          </thead>
          <tbody id="ratingsBody">
            <tr><td colspan="6" style="text-align:center;padding:30px;color:var(--text-muted);">Loading ratings...</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('ratingSearch')?.addEventListener('input', (e) => {
    searchTerm = e.target.value.trim().toLowerCase();
    renderRatingsTable();
  });
  document.getElementById('ratingStarFilter')?.addEventListener('change', (e) => {
    starFilter = e.target.value;
    renderRatingsTable();
  });

  try {
    const res = await api.getRatings();
    allRatings = res.ratings || res.data || [];
    updateRatingsSummary();
    renderRatingsTable();
  } catch (err) {
    const tbody = document.getElementById('ratingsBody');
    if (tbody) tbody.innerHTML = `<tr><td colspan="6" style="color:var(--danger);text-align:center;padding:24px;">Error: ${escapeHtml(err.message)}</td></tr>`;
  }
}

function updateRatingsSummary() {
  const total = allRatings.length;
  const counts = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  let sum = 0;

  allRatings.forEach((r) => {
    const score = Number(r.stars ?? r.rating ?? 0);
    sum += score;
    const rounded = Math.max(1, Math.min(5, Math.round(score || 5)));
    counts[rounded] += 1;
  });

  const avg = total ? (sum / total).toFixed(2) : '0.00';
  const set = (id, v) => { const n = document.getElementById(id); if (n) n.textContent = v; };
  set('rKpiTotal', total);
  set('rKpiAvg', `${avg} ★`);
  set('rKpiFive', counts[5]);
  set('rKpiLow', counts[1] + counts[2]);

  const bar = document.getElementById('ratingDistBar');
  const legend = document.getElementById('ratingDistLegend');
  const denom = total || 1;
  if (bar) {
    bar.innerHTML = `
      <div class="dist-seg" style="width:${(counts[5] / denom) * 100}%;background:var(--primary);" title="5★: ${counts[5]}"></div>
      <div class="dist-seg" style="width:${(counts[4] / denom) * 100}%;background:var(--info);" title="4★: ${counts[4]}"></div>
      <div class="dist-seg" style="width:${(counts[3] / denom) * 100}%;background:var(--accent);" title="3★: ${counts[3]}"></div>
      <div class="dist-seg" style="width:${((counts[2] + counts[1]) / denom) * 100}%;background:var(--danger);" title="1-2★: ${counts[1] + counts[2]}"></div>
    `;
  }
  if (legend) {
    legend.innerHTML = `5★ (${counts[5]}) &nbsp;•&nbsp; 4★ (${counts[4]}) &nbsp;•&nbsp; 3★ (${counts[3]}) &nbsp;•&nbsp; ≤2★ (${counts[1] + counts[2]})`;
  }
}

function renderRatingsTable() {
  const tbody = document.getElementById('ratingsBody');
  if (!tbody) return;

  const rows = allRatings.filter((r) => {
    const score = Number(r.stars ?? r.rating ?? 0);
    if (starFilter && Math.round(score) !== Number(starFilter)) return false;
    if (searchTerm) {
      const hay = `${r.fromUser?.name || ''} ${r.toUser?.name || ''} ${r.feedback || r.comment || ''} ${r.job?.workType || ''}`.toLowerCase();
      if (!hay.includes(searchTerm)) return false;
    }
    return true;
  });

  if (!rows.length) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:30px;color:var(--text-muted);">No ratings match your criteria.</td></tr>';
    return;
  }

  tbody.innerHTML = rows.map((r) => {
    const score = r.stars ?? r.rating ?? 0;
    const context = r.job?.workType || r.job?.title || (r.bookingId ? `Machinery Rental #${String(r.bookingId).slice(-6)}` : 'Job Feedback');
    const dt = r.createdAt ? new Date(r.createdAt).toLocaleDateString('en-IN') : '—';
    return `
      <tr>
        <td><strong>${escapeHtml(r.fromUser?.name || r.reviewer?.name || 'User')}</strong></td>
        <td><strong>${escapeHtml(r.toUser?.name || r.reviewee?.name || 'Recipient')}</strong></td>
        <td><span style="font-size:12px;">${escapeHtml(context)}</span></td>
        <td>${renderStars(score)}</td>
        <td style="max-width:260px;white-space:normal;font-size:12.5px;color:var(--text-muted);">${escapeHtml(r.feedback || r.comment || 'No written comment')}</td>
        <td style="font-size:12px;color:var(--text-muted);">${escapeHtml(dt)}</td>
      </tr>
    `;
  }).join('');
}
