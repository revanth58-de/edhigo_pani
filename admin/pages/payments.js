import { api, escapeHtml } from '../api.js';

let currentTab = 'transactions';
let currentPage = 1;
const PAGE_LIMIT = 50;
let sortField = 'createdAt';
let sortOrder = 'desc';
let currentFilters = { status: '', search: '', method: '' };
let activeSettleTarget = null;
let lastLoadedRows = [];

function formatCurrency(val) {
  return '₹' + Number(val || 0).toLocaleString('en-IN');
}

function getStatusBadge(status) {
  const s = String(status || '').toLowerCase();
  if (s === 'paid' || s === 'settled' || s === 'completed') return '<span class="badge badge-green">Paid</span>';
  if (s === 'pending' || s === 'unpaid') return '<span class="badge badge-amber">Pending</span>';
  if (s === 'failed' || s === 'refunded') return `<span class="badge badge-red">${escapeHtml(s.toUpperCase())}</span>`;
  return `<span class="badge badge-gray">${escapeHtml(s || 'unknown')}</span>`;
}

function getMethodBadge(method) {
  const m = String(method || 'UPI').toUpperCase();
  if (m.includes('UPI')) return '<span class="badge badge-blue">📱 UPI</span>';
  if (m.includes('CASH')) return '<span class="badge badge-amber">💵 Cash</span>';
  if (m.includes('NETBANKING')) return '<span class="badge badge-purple">🏛 NetBanking</span>';
  if (m.includes('CARD')) return '<span class="badge badge-purple">💳 Card</span>';
  return `<span class="badge badge-gray">${escapeHtml(m)}</span>`;
}

export async function loadPayments(container) {
  if (!container) container = document.getElementById('page-payments');
  if (!container) return;

  container.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:18px;">
      <div class="pill-tabs" role="tablist" style="margin-bottom:0;">
        <button id="tabTransactionsBtn" class="pill-tab ${currentTab === 'transactions' ? 'active' : ''}" type="button">💳 All Transactions</button>
        <button id="tabOrdersBtn" class="pill-tab ${currentTab === 'orders' ? 'active' : ''}" type="button">🔄 Payment Orders</button>
        <button id="tabSettlementsBtn" class="pill-tab ${currentTab === 'settlements' ? 'active' : ''}" type="button">
          🏦 Worker Settlements
          <span id="pendingSettlePill" class="badge badge-amber" style="margin-left:6px;display:none;">0</span>
        </button>
      </div>
      <div style="display:flex;gap:8px;align-items:center;">
        <button id="exportCsvBtn" class="btn btn-sm btn-secondary" type="button">📥 Export CSV</button>
      </div>
    </div>

    <div id="payKpis" class="kpi-strip" style="margin-bottom:18px;">
      <div class="stat-card"><div class="stat-label">Loading Metrics...</div><div class="stat-value">—</div></div>
    </div>

    <div id="payMethodBreakdown" class="card" style="margin-bottom:18px;padding:16px 20px;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px;">
        <span style="font-size:13px;font-weight:700;color:var(--text);">Payment Channel Mix (Current View)</span>
        <span id="payMethodLegend" style="font-size:12px;color:var(--text-muted);">Loading...</span>
      </div>
      <div id="payMethodBar" class="dist-bar"></div>
    </div>

    <div class="card">
      <div class="card-header" style="flex-wrap:wrap;gap:12px;">
        <div>
          <h3 id="payTableTitle" style="margin:0;">Transaction Ledger</h3>
          <span id="payTableSubtitle" style="font-size:12px;color:var(--text-muted);">Real-time platform payments and commission ledger</span>
        </div>
        <div class="filters-bar" style="margin:0;">
          <input id="paySearch" class="search-input" type="search" placeholder="Search payer, job, UTR, ID..." value="${escapeHtml(currentFilters.search)}" style="min-width:220px;" />
          <select id="payStatusFilter" class="filter-select">
            <option value="">All Statuses</option>
            <option value="completed">Completed</option>
            <option value="paid">Paid</option>
            <option value="pending">Pending</option>
            <option value="settled">Settled</option>
            <option value="failed">Failed</option>
          </select>
          <select id="payMethodFilter" class="filter-select">
            <option value="">All Methods</option>
            <option value="UPI">UPI</option>
            <option value="CARD">Card (Dinasari Pay)</option>
            <option value="NETBANKING">NetBanking</option>
            <option value="CASH">Cash</option>
          </select>
        </div>
      </div>

      <div id="payActiveFilters" class="active-filters" style="padding:10px 20px 0;"></div>

      <div class="table-wrap">
        <table id="financialTable">
          <thead><tr id="tableHeaders"></tr></thead>
          <tbody id="financialBody">
            <tr><td colspan="8" style="text-align:center;padding:32px;color:var(--text-muted);">Loading financial records...</td></tr>
          </tbody>
        </table>
      </div>
      <div id="payPagination" class="pagination-bar" style="padding:14px 20px;display:flex;justify-content:space-between;align-items:center;"></div>
    </div>
  `;

  bindPaymentEvents();
  await refreshFinancialView();
}

function bindPaymentEvents() {
  const tabTx = document.getElementById('tabTransactionsBtn');
  const tabOrders = document.getElementById('tabOrdersBtn');
  const tabSettle = document.getElementById('tabSettlementsBtn');
  const searchEl = document.getElementById('paySearch');
  const statusEl = document.getElementById('payStatusFilter');
  const methodEl = document.getElementById('payMethodFilter');
  const exportBtn = document.getElementById('exportCsvBtn');

  if (tabTx) {
    tabTx.onclick = () => {
      currentTab = 'transactions';
      currentPage = 1;
      tabTx.classList.add('active');
      tabOrders?.classList.remove('active');
      tabSettle?.classList.remove('active');
      refreshFinancialView();
    };
  }

  if (tabOrders) {
    tabOrders.onclick = () => {
      currentTab = 'orders';
      currentPage = 1;
      tabOrders.classList.add('active');
      tabTx?.classList.remove('active');
      tabSettle?.classList.remove('active');
      refreshFinancialView();
    };
  }

  if (tabSettle) {
    tabSettle.onclick = () => {
      currentTab = 'settlements';
      currentPage = 1;
      tabSettle.classList.add('active');
      tabTx?.classList.remove('active');
      tabOrders?.classList.remove('active');
      if (statusEl) {
        statusEl.value = '';
        currentFilters.status = '';
      }
      refreshFinancialView();
    };
  }

  let debounce = null;
  if (searchEl) {
    searchEl.oninput = (e) => {
      clearTimeout(debounce);
      debounce = setTimeout(() => {
        currentFilters.search = e.target.value.trim();
        currentPage = 1;
        refreshFinancialView();
      }, 280);
    };
  }

  if (statusEl) {
    statusEl.value = currentFilters.status;
    statusEl.onchange = (e) => {
      currentFilters.status = e.target.value;
      currentPage = 1;
      refreshFinancialView();
    };
  }

  if (methodEl) {
    methodEl.value = currentFilters.method;
    methodEl.onchange = (e) => {
      currentFilters.method = e.target.value;
      currentPage = 1;
      refreshFinancialView();
    };
  }

  if (exportBtn) {
    exportBtn.onclick = exportFinancialCsv;
  }

  const cancelBtn = document.getElementById('settleCancelBtn');
  const confirmBtn = document.getElementById('settleConfirmBtn');
  const modal = document.getElementById('settlePaymentModal');
  if (cancelBtn && modal) {
    cancelBtn.onclick = () => {
      modal.classList.remove('open');
      activeSettleTarget = null;
    };
  }
  if (confirmBtn) {
    confirmBtn.onclick = submitSettlement;
  }

  const voucherModal = document.getElementById('payoutVoucherModal');
  const voucherCloseBtn = document.getElementById('voucherCloseBtn');
  const voucherCloseTop = document.getElementById('voucherCloseTop');
  const voucherPrintBtn = document.getElementById('voucherPrintBtn');
  if (voucherCloseBtn && voucherModal) voucherCloseBtn.onclick = () => voucherModal.classList.remove('open');
  if (voucherCloseTop && voucherModal) voucherCloseTop.onclick = () => voucherModal.classList.remove('open');
  if (voucherPrintBtn) voucherPrintBtn.onclick = () => window.print();
}

function renderActiveFilterChips() {
  const el = document.getElementById('payActiveFilters');
  if (!el) return;
  const chips = [];
  if (currentFilters.search) chips.push({ key: 'search', label: `Search: "${currentFilters.search}"` });
  if (currentFilters.status) chips.push({ key: 'status', label: `Status: ${currentFilters.status}` });
  if (currentFilters.method) chips.push({ key: 'method', label: `Method: ${currentFilters.method}` });
  if (!chips.length) {
    el.innerHTML = '';
    return;
  }
  el.innerHTML = chips.map((c) => `
    <span class="filter-chip" data-clear="${escapeHtml(c.key)}">
      ${escapeHtml(c.label)} ✕
    </span>
  `).join('') + `<button type="button" id="payClearAllBtn" class="btn btn-xs btn-secondary">Reset</button>`;

  el.querySelectorAll('.filter-chip[data-clear]').forEach((chip) => {
    chip.onclick = () => {
      const k = chip.dataset.clear;
      currentFilters[k] = '';
      if (k === 'search') { const s = document.getElementById('paySearch'); if (s) s.value = ''; }
      if (k === 'status') { const s = document.getElementById('payStatusFilter'); if (s) s.value = ''; }
      if (k === 'method') { const s = document.getElementById('payMethodFilter'); if (s) s.value = ''; }
      currentPage = 1;
      refreshFinancialView();
    };
  });
  document.getElementById('payClearAllBtn')?.addEventListener('click', () => {
    currentFilters = { status: '', search: '', method: '' };
    ['paySearch', 'payStatusFilter', 'payMethodFilter'].forEach((id) => {
      const node = document.getElementById(id);
      if (node) node.value = '';
    });
    currentPage = 1;
    refreshFinancialView();
  });
}

async function refreshFinancialView() {
  renderActiveFilterChips();
  const tbody = document.getElementById('financialBody');
  const headersEl = document.getElementById('tableHeaders');
  const titleEl = document.getElementById('payTableTitle');
  const subEl = document.getElementById('payTableSubtitle');
  if (!tbody || !headersEl) return;

  tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:28px;color:var(--text-muted);">Loading...</td></tr>';

  try {
    const params = new URLSearchParams({
      page: String(currentPage),
      limit: String(PAGE_LIMIT),
    });
    if (currentFilters.search) params.set('search', currentFilters.search);
    if (currentFilters.status) params.set('status', currentFilters.status);

    api.getSettlements('?status=pending&limit=1').then((sRes) => {
      const pendingCount = sRes.total ?? (sRes.settlements || []).length ?? 0;
      const pill = document.getElementById('pendingSettlePill');
      if (pill) {
        pill.textContent = pendingCount;
        pill.style.display = pendingCount > 0 ? 'inline-flex' : 'none';
      }
    }).catch(() => {});

    if (currentTab === 'transactions') {
      if (titleEl) titleEl.textContent = 'Transaction Ledger';
      if (subEl) subEl.textContent = 'All worker payouts, platform commission splits & gateway references';

      if (currentFilters.method) params.set('method', currentFilters.method.toLowerCase());
      const res = await api.getPayments(`?${params.toString()}`);
      let rows = res.payments || res.data || [];
      const pagination = {
        page: res.page || currentPage,
        totalPages: res.pages || res.pagination?.pages || 1,
        total: res.total ?? rows.length,
      };

      rows = sortRows(rows);
      lastLoadedRows = rows;

      renderTransactionsKpis(rows, pagination.total);
      renderMethodBreakdown(rows);

      headersEl.innerHTML = `
        <th data-sort="id" style="cursor:pointer;">Ref ID</th>
        <th>Farmer / Payer</th>
        <th>Worker / Payee</th>
        <th>Job</th>
        <th data-sort="amount" style="cursor:pointer;">Gross / Fee</th>
        <th>Method</th>
        <th data-sort="status" style="cursor:pointer;">Status</th>
        <th data-sort="createdAt" style="cursor:pointer;">Date & Actions</th>
      `;
      bindSortHeaders();

      if (!rows.length) {
        tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:32px;color:var(--text-muted);">No transactions match your filters.</td></tr>';
      } else {
        tbody.innerHTML = rows.map((p) => {
          const payer = p.farmer?.name || p.payer?.name || 'Farmer';
          const payee = p.worker?.name || p.payee?.name || 'Worker';
          const jobTitle = p.job?.workType || (p.jobId ? `Job #${String(p.jobId).slice(-6)}` : 'Direct');
          const gross = Number(p.amount || p.totalAmount || 0);
          const fee = Number(p.platformFee || p.commission || 0);
          const isPaid = ['paid', 'completed', 'settled'].includes(String(p.status || '').toLowerCase());
          const dateStr = p.createdAt ? new Date(p.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' }) : '-';
          return `
            <tr>
              <td><span class="mono" style="font-size:11px;color:var(--text-muted);">${escapeHtml(String(p.id || '').slice(-8))}</span></td>
              <td><strong>${escapeHtml(payer)}</strong></td>
              <td>${escapeHtml(payee)}</td>
              <td><span style="font-size:12px;">${escapeHtml(jobTitle)}</span></td>
              <td>
                <div style="font-weight:700;color:var(--text);">${formatCurrency(gross)}</div>
                ${fee > 0 ? `<div style="font-size:11px;color:var(--primary);">Fee: ${formatCurrency(fee)}</div>` : ''}
              </td>
              <td>${getMethodBadge(p.method)}</td>
              <td>${getStatusBadge(p.status)}</td>
              <td>
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  <span style="font-size:11px;color:var(--text-muted);">${escapeHtml(dateStr)}</span>
                  ${!isPaid ? `<button class="btn btn-xs btn-success" onclick="window._markAdminPay('${escapeHtml(p.id)}', 'completed')">✓ Mark Paid</button>` : ''}
                  ${String(p.status || '').toLowerCase() === 'completed' ? `<button class="btn btn-xs btn-danger" onclick="window._refundPayment('${escapeHtml(p.id)}', ${gross})">↩ Refund</button>` : ''}
                  <button class="btn btn-xs btn-secondary" onclick="window._viewVoucher('${escapeHtml(p.id)}')">🧾</button>
                </div>
              </td>
            </tr>
          `;
        }).join('');
      }
      renderPagination(pagination);
    } else if (currentTab === 'orders') {
      if (titleEl) titleEl.textContent = 'Dinasari Pay Checkout Orders';
      if (subEl) subEl.textContent = 'Live gateway-agnostic order attempts, UTR verification & TTL reconciliation';

      const res = await api.getPaymentOrders(`?${params.toString()}`);
      let rows = res.orders || [];
      const pagination = {
        page: res.page || currentPage,
        totalPages: res.pages || 1,
        total: res.total ?? rows.length,
      };
      lastLoadedRows = rows;

      renderTransactionsKpis(rows, pagination.total);
      renderMethodBreakdown(rows);

      headersEl.innerHTML = `
        <th>Order Code</th>
        <th>Farmer</th>
        <th>Context</th>
        <th>Amount / Split</th>
        <th>Provider / Method</th>
        <th>UTR</th>
        <th>Status</th>
        <th>Actions</th>
      `;

      if (!rows.length) {
        tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:32px;color:var(--text-muted);">No checkout orders match your filters.</td></tr>';
      } else {
        tbody.innerHTML = rows.map((o) => {
          const farmerName = o.farmer?.name || 'Farmer';
          const ctx = o.job?.workType || (o.bookingId ? `Machinery (${o.booking?.slot || 'Slot'})` : 'Order');
          const canSync = ['created', 'attempted'].includes(String(o.status || '').toLowerCase());
          return `
            <tr>
              <td><span class="mono" style="font-size:11px;font-weight:700;">${escapeHtml(o.orderCode)}</span></td>
              <td><strong>${escapeHtml(farmerName)}</strong><div style="font-size:11px;color:var(--text-muted);">${escapeHtml(o.farmer?.phone || '')}</div></td>
              <td><span style="font-size:12px;">${escapeHtml(ctx)}</span></td>
              <td><div style="font-weight:700;">${formatCurrency(o.amount)}</div><div style="font-size:11px;color:var(--primary);">Fee: ${formatCurrency(o.commissionAmount)}</div></td>
              <td>${getMethodBadge(o.method || o.provider)}</td>
              <td><span class="mono" style="font-size:11px;">${escapeHtml(o.utr || '—')}</span></td>
              <td>${getStatusBadge(o.status)}</td>
              <td>
                ${canSync
                  ? `<button class="btn btn-xs btn-secondary" onclick="window._syncOrder('${escapeHtml(o.id)}')">🔄 Sync</button>`
                  : `<span style="font-size:11px;color:var(--text-muted);">Finalized</span>`}
              </td>
            </tr>
          `;
        }).join('');
      }
      renderPagination(pagination);
    } else {
      if (titleEl) titleEl.textContent = 'Worker & Leader Settlements';
      if (subEl) subEl.textContent = 'Manual NEFT / UPI settlement queue for completed jobs';

      const res = await api.getSettlements(`?${params.toString()}`);
      let rows = res.settlements || res.data || [];
      const pagination = {
        page: res.page || currentPage,
        totalPages: res.pages || res.pagination?.pages || 1,
        total: res.total ?? rows.length,
      };
      rows = sortRows(rows);
      lastLoadedRows = rows;

      renderSettlementKpis(rows, pagination.total);
      renderMethodBreakdown(rows);

      headersEl.innerHTML = `
        <th>Ref ID</th>
        <th>Recipient</th>
        <th>Job Context</th>
        <th>Net Payout</th>
        <th>UTR / Reference</th>
        <th>Status</th>
        <th>Actions</th>
      `;

      if (!rows.length) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:32px;color:var(--text-muted);">No pending or completed settlements found.</td></tr>';
      } else {
        tbody.innerHTML = rows.map((s) => {
          const recipient = s.worker?.name || s.recipient?.name || 'Worker';
          const context = s.payment?.job?.workType || s.payment?.farmer?.name || 'Worker Payout';
          const net = Number(s.netAmount || s.workerAmount || s.amount || s.payment?.amount || 0);
          const utr = s.utr || s.referenceId || s.transactionRef || '—';
          const isSettled = ['settled', 'paid', 'completed'].includes(String(s.status || '').toLowerCase());
          return `
            <tr>
              <td><span class="mono" style="font-size:11px;color:var(--text-muted);">${escapeHtml(String(s.id || '').slice(-8))}</span></td>
              <td><strong>${escapeHtml(recipient)}</strong><div style="font-size:11px;color:var(--text-muted);">${escapeHtml(s.worker?.phone || '')}</div></td>
              <td><span style="font-size:12px;color:var(--text-muted);">${escapeHtml(context)}</span></td>
              <td><strong style="color:var(--primary);">${formatCurrency(net)}</strong></td>
              <td><span class="mono" style="font-size:12px;">${escapeHtml(utr)}</span></td>
              <td>${getStatusBadge(s.status || 'pending')}</td>
              <td>
                <div style="display:flex;gap:6px;">
                  ${!isSettled
                    ? `<button class="btn btn-xs btn-primary" onclick="window._openSettleModal('${escapeHtml(s.id)}', '${escapeHtml(recipient)}', ${net})">🏦 Settle Now</button>`
                    : `<button class="btn btn-xs btn-secondary" onclick="window._viewVoucher('${escapeHtml(s.id)}')">🧾 Voucher</button>`}
                </div>
              </td>
            </tr>
          `;
        }).join('');
      }
      renderPagination(pagination);
    }
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="8" style="color:var(--danger);text-align:center;padding:24px;">Error loading financial data: ${escapeHtml(err.message)}</td></tr>`;
  }
}

function renderTransactionsKpis(rows, totalCount) {
  const kpiEl = document.getElementById('payKpis');
  if (!kpiEl) return;
  const totalVol = rows.reduce((sum, p) => sum + Number(p.amount || p.totalAmount || 0), 0);
  const totalFees = rows.reduce((sum, p) => sum + Number(p.platformFee || p.commission || 0), 0);
  const paidVol = rows
    .filter((p) => ['paid', 'completed', 'settled'].includes(String(p.status || '').toLowerCase()))
    .reduce((sum, p) => sum + Number(p.amount || p.totalAmount || 0), 0);
  const pendingCount = rows.filter((p) => String(p.status || '').toLowerCase() === 'pending').length;

  kpiEl.innerHTML = `
    <div class="stat-card clickable" onclick="document.getElementById('payStatusFilter').value='';document.getElementById('payStatusFilter').dispatchEvent(new Event('change'))">
      <div class="stat-label">Page / Total Records</div>
      <div class="stat-value">${rows.length} <span style="font-size:13px;font-weight:500;color:var(--text-muted);">/ ${totalCount}</span></div>
    </div>
    <div class="stat-card">
      <div class="stat-label">Gross Volume (Page)</div>
      <div class="stat-value" style="color:var(--primary);">${formatCurrency(totalVol)}</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">Platform Fees (Page)</div>
      <div class="stat-value" style="color:var(--info);">${formatCurrency(totalFees)}</div>
    </div>
    <div class="stat-card clickable" onclick="document.getElementById('payStatusFilter').value='pending';document.getElementById('payStatusFilter').dispatchEvent(new Event('change'))">
      <div class="stat-label">Pending Clearing</div>
      <div class="stat-value" style="color:var(--accent);">${pendingCount} <span style="font-size:12px;color:var(--text-muted);font-weight:500;">(${formatCurrency(Math.max(0, totalVol - paidVol))})</span></div>
    </div>
  `;
}

function renderSettlementKpis(rows, totalCount) {
  const kpiEl = document.getElementById('payKpis');
  if (!kpiEl) return;
  const pending = rows.filter((s) => !['settled', 'paid', 'completed'].includes(String(s.status || '').toLowerCase()));
  const settled = rows.filter((s) => ['settled', 'paid', 'completed'].includes(String(s.status || '').toLowerCase()));
  const pendingAmt = pending.reduce((sum, s) => sum + Number(s.netAmount || s.workerAmount || s.amount || s.payment?.amount || 0), 0);
  const settledAmt = settled.reduce((sum, s) => sum + Number(s.netAmount || s.workerAmount || s.amount || s.payment?.amount || 0), 0);

  kpiEl.innerHTML = `
    <div class="stat-card"><div class="stat-label">Total Queue</div><div class="stat-value">${totalCount}</div></div>
    <div class="stat-card"><div class="stat-label">Pending Payouts</div><div class="stat-value" style="color:var(--accent);">${pending.length}</div></div>
    <div class="stat-card"><div class="stat-label">Pending Liability</div><div class="stat-value" style="color:var(--danger);">${formatCurrency(pendingAmt)}</div></div>
    <div class="stat-card"><div class="stat-label">Disbursed (Page)</div><div class="stat-value" style="color:var(--primary);">${formatCurrency(settledAmt)}</div></div>
  `;
}

function renderMethodBreakdown(rows) {
  const bar = document.getElementById('payMethodBar');
  const legend = document.getElementById('payMethodLegend');
  if (!bar || !legend) return;
  let upi = 0, cash = 0, card = 0;
  rows.forEach((r) => {
    const m = String(r.method || r.payment?.method || 'UPI').toUpperCase();
    const amt = Number(r.amount || r.totalAmount || r.netAmount || 1);
    if (m.includes('CASH')) cash += amt;
    else if (m.includes('CARD') || m.includes('RAZORPAY')) card += amt;
    else upi += amt;
  });
  const total = upi + cash + card || 1;
  const pUpi = Math.round((upi / total) * 100);
  const pCash = Math.round((cash / total) * 100);
  const pCard = Math.max(0, 100 - pUpi - pCash);

  bar.innerHTML = `
    <div class="dist-seg" style="width:${pUpi}%;background:var(--info);" title="UPI: ${formatCurrency(upi)}"></div>
    <div class="dist-seg" style="width:${pCash}%;background:var(--accent);" title="Cash: ${formatCurrency(cash)}"></div>
    <div class="dist-seg" style="width:${pCard}%;background:#8b5cf6;" title="Razorpay/Card: ${formatCurrency(card)}"></div>
  `;
  legend.innerHTML = `
    <span style="color:var(--info);">● UPI ${pUpi}%</span> &nbsp;
    <span style="color:var(--accent);">● Cash ${pCash}%</span> &nbsp;
    <span style="color:#c4b5fd;">● Razorpay ${pCard}%</span>
  `;
}

function sortRows(rows) {
  return [...rows].sort((a, b) => {
    let va = a[sortField];
    let vb = b[sortField];
    if (sortField === 'amount') {
      va = Number(a.amount || a.totalAmount || a.netAmount || 0);
      vb = Number(b.amount || b.totalAmount || b.netAmount || 0);
    } else if (sortField === 'createdAt') {
      va = new Date(a.createdAt || 0).getTime();
      vb = new Date(b.createdAt || 0).getTime();
    } else {
      va = String(va || '').toLowerCase();
      vb = String(vb || '').toLowerCase();
    }
    if (va < vb) return sortOrder === 'asc' ? -1 : 1;
    if (va > vb) return sortOrder === 'asc' ? 1 : -1;
    return 0;
  });
}

function bindSortHeaders() {
  document.querySelectorAll('#tableHeaders th[data-sort]').forEach((th) => {
    th.onclick = () => {
      const f = th.dataset.sort;
      if (sortField === f) sortOrder = sortOrder === 'asc' ? 'desc' : 'asc';
      else { sortField = f; sortOrder = 'desc'; }
      refreshFinancialView();
    };
  });
}

function renderPagination(pagination) {
  const el = document.getElementById('payPagination');
  if (!el) return;
  const { page = 1, totalPages = 1, total = 0 } = pagination;
  el.innerHTML = `
    <span style="font-size:12px;color:var(--text-muted);">Showing page <strong>${page}</strong> of <strong>${totalPages}</strong> (${total} records)</span>
    <div style="display:flex;gap:8px;">
      <button class="btn btn-sm btn-secondary" ${page <= 1 ? 'disabled' : ''} onclick="window._financialPage(${page - 1})">← Prev</button>
      <button class="btn btn-sm btn-secondary" ${page >= totalPages ? 'disabled' : ''} onclick="window._financialPage(${page + 1})">Next →</button>
    </div>
  `;
}

window._financialPage = (p) => {
  if (p < 1) return;
  currentPage = p;
  refreshFinancialView();
};

window._markAdminPay = async (id, status) => {
  try {
    await api.updatePayment(id, { status });
    if (window.showToast) window.showToast(`Payment marked ${status}`);
    await refreshFinancialView();
  } catch (err) {
    if (window.showToast) window.showToast(err.message, 'error');
    else alert('Failed to update payment: ' + err.message);
  }
};

window._openSettleModal = (id, name, amount) => {
  const modal = document.getElementById('settlePaymentModal');
  const details = document.getElementById('settleModalDetails');
  const utrInput = document.getElementById('settleUtrInput');
  const check = document.getElementById('settleConfirmCheck');
  if (!modal || !details) return;
  activeSettleTarget = { id, name, amount };
  details.innerHTML = `Recipient: <strong>${escapeHtml(name)}</strong><br/>Payout Amount: <strong style="color:var(--primary);">${formatCurrency(amount)}</strong><br/>Record ID: <span class="mono">${escapeHtml(id)}</span>`;
  if (utrInput) utrInput.value = '';
  if (check) check.checked = false;
  modal.classList.add('open');
};

async function submitSettlement() {
  if (!activeSettleTarget) return;
  const utrInput = document.getElementById('settleUtrInput');
  const check = document.getElementById('settleConfirmCheck');
  const modal = document.getElementById('settlePaymentModal');
  const utr = utrInput?.value?.trim() || '';
  if (!utr) { alert('Please enter a valid UTR or NEFT/UPI bank reference number.'); return; }
  if (!check?.checked) { alert('Please confirm you verified the bank transfer before recording settlement.'); return; }

  try {
    await api.settlePayment(activeSettleTarget.id, { utr });
    if (modal) modal.classList.remove('open');
    activeSettleTarget = null;
    if (window.showToast) window.showToast('Settlement processed successfully');
    await refreshFinancialView();
  } catch (err) {
    if (window.showToast) window.showToast(err.message, 'error');
    else alert('Settlement failed: ' + err.message);
  }
}

window._viewVoucher = (id) => {
  const row = lastLoadedRows.find((r) => String(r.id) === String(id));
  const modal = document.getElementById('payoutVoucherModal');
  const area = document.getElementById('printableVoucherArea');
  if (!modal || !area || !row) return;
  const payer = row.farmer?.name || row.payment?.farmer?.name || 'DINASARI Platform';
  const payee = row.worker?.name || row.recipient?.name || 'Registered Partner';
  const amt = Number(row.netAmount || row.amount || row.totalAmount || row.payment?.amount || 0);
  const fee = Number(row.platformFee || row.commission || 0);
  const dt = row.createdAt ? new Date(row.createdAt).toLocaleString('en-IN') : new Date().toLocaleString('en-IN');

  area.innerHTML = `
    <div class="voucher-box">
      <div class="voucher-header">
        <div>
          <div class="voucher-brand">DINASARI</div>
          <div class="voucher-title">Workforce Payout Voucher</div>
        </div>
        <div class="voucher-seal">${escapeHtml(String(row.status || 'completed').toUpperCase())}</div>
      </div>
      <div class="voucher-row"><span>Voucher / Txn ID</span><span class="mono"><strong>${escapeHtml(row.id)}</strong></span></div>
      <div class="voucher-row"><span>Date</span><span>${escapeHtml(dt)}</span></div>
      <div class="voucher-row"><span>Payer</span><span>${escapeHtml(payer)}</span></div>
      <div class="voucher-row"><span>Payee</span><span><strong>${escapeHtml(payee)}</strong></span></div>
      <div class="voucher-row"><span>Method / UTR</span><span>${escapeHtml(row.method || 'UPI')} (${escapeHtml(row.utr || row.upiRef || row.transactionId || 'N/A')})</span></div>
      <div class="voucher-row"><span>Platform Fee</span><span>${formatCurrency(fee)}</span></div>
      <div class="voucher-row total"><span>Settled Amount</span><span>${formatCurrency(amt)}</span></div>
    </div>
  `;
  modal.classList.add('open');
};

async function exportFinancialCsv() {
  try {
    const params = new URLSearchParams({ page: '1', limit: '500' });
    if (currentFilters.search) params.set('search', currentFilters.search);
    if (currentFilters.status) params.set('status', currentFilters.status);
    const res = currentTab === 'transactions'
      ? await api.getPayments(`?${params.toString()}`)
      : await api.getSettlements(`?${params.toString()}`);
    const rows = res.payments || res.settlements || res.data || [];
    const header = ['ID', 'Status', 'Method', 'Amount', 'PlatformFee', 'UTR', 'CreatedAt'];
    const csvLines = [header.join(',')];
    rows.forEach((r) => {
      const vals = [
        r.id,
        r.status,
        r.method || 'UPI',
        r.amount || r.netAmount || r.totalAmount || 0,
        r.platformFee || r.commission || 0,
        r.utr || r.upiRef || r.transactionId || '',
        r.createdAt || '',
      ].map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`);
      csvLines.push(vals.join(','));
    });
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dinasari_${currentTab}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  } catch (err) {
    alert('CSV export failed: ' + err.message);
  }
}

window._syncOrder = async (orderId) => {
  try {
    await api.syncPaymentOrder(orderId);
    if (window.showToast) window.showToast('Order status synchronized');
    await refreshFinancialView();
  } catch (err) {
    if (window.showToast) window.showToast(err.message, 'error');
    else alert('Sync failed: ' + err.message);
  }
};

window._refundPayment = async (paymentId, maxAmount) => {
  const reason = prompt(`Issue refund up to ${formatCurrency(maxAmount)}. Enter reason:`, 'Dispute / Cancelled work');
  if (reason === null) return;
  try {
    await api.refundPayment(paymentId, { amount: maxAmount, reason });
    if (window.showToast) window.showToast('Refund processed successfully');
    await refreshFinancialView();
  } catch (err) {
    if (window.showToast) window.showToast(err.message, 'error');
    else alert('Refund failed: ' + err.message);
  }
};
