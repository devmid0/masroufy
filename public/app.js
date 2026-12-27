'use strict';

(() => {
  const VIEW_TITLES = {
    overview: 'النظرة العامة',
    transactions: 'المعاملات',
    wallets: 'المحافظ والحسابات',
    budgets: 'الميزانيات',
    goals: 'الأهداف والالتزامات',
    settings: 'الإعدادات والنسخ'
  };

  const WALLET_TYPE_LABELS = {
    cash: 'كاش / نقدي',
    bank: 'حساب بنكي',
    ewallet: 'محفظة إلكترونية',
    card: 'بطاقة ائتمان / خصم',
    mobile_wallet: 'محفظة إلكترونية',
    instapay: 'انستاباي / بنكي',
    credit: 'بطاقة ائتمان',
    other: 'أخرى'
  };

  const COMMITMENT_KIND_LABELS = {
    bill: 'فاتورة',
    installment: 'قسط',
    subscription: 'اشتراك',
    rent: 'إيجار'
  };

  const GUEST_MODE_KEY = 'masroufy_guest_mode_v1';
  const REMINDER_STORAGE_KEY = 'masroufy_reminder_v1';
  const APPLOCK_STORAGE_PREFIX = 'masroufy_applock_v1_';

  const CURRENCY_SYMBOLS = {
    EGP: 'ج.م',
    SAR: 'ر.س',
    AED: 'د.إ',
    KWD: 'د.ك',
    QAR: 'ر.ق',
    BHD: 'د.ب',
    OMR: 'ر.ع',
    JOD: 'د.أ',
    MAD: 'د.م',
    USD: '$',
    EUR: '€',
    GBP: '£'
  };

  const COUNTRY_TO_CURRENCY = {
    EG: 'EGP',
    SA: 'SAR',
    AE: 'AED',
    KW: 'KWD',
    QA: 'QAR',
    BH: 'BHD',
    OM: 'OMR',
    JO: 'JOD',
    MA: 'MAD',
    US: 'USD',
    EU: 'EUR',
    GB: 'GBP'
  };

  const DEFAULT_RATES_TO_EGP = {
    EGP: 1,
    SAR: 13.3,
    AED: 13.6,
    KWD: 162,
    QAR: 13.7,
    BHD: 132.6,
    OMR: 129.8,
    JOD: 70.5,
    MAD: 5,
    USD: 50,
    EUR: 54,
    GBP: 63
  };

  function detectDefaultCountryFromTimezone() {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      if (tz.includes('Riyadh')) return 'SA';
      if (tz.includes('Dubai')) return 'AE';
      if (tz.includes('Kuwait')) return 'KW';
      if (tz.includes('Qatar')) return 'QA';
      if (tz.includes('Bahrain')) return 'BH';
      if (tz.includes('Muscat')) return 'OM';
      if (tz.includes('Amman')) return 'JO';
      if (tz.includes('Casablanca')) return 'MA';
      if (tz.includes('London')) return 'GB';
      if (tz.startsWith('Europe/')) return 'EU';
      if (tz.startsWith('America/')) return 'US';
    } catch { /* ignore */ }
    return 'EG';
  }

  const appState = {
    data: null,
    selectedMonth: null,
    activeView: 'overview',
    confirmResolver: null,
    authMode: 'signin',
    gateAuthMode: 'signin',
    guestMode: typeof sessionStorage !== 'undefined' && sessionStorage.getItem('masroufy_guest_mode_v1') === '1',
    isUnlocked: false,
    pendingReceiptDataUrl: null,
    deferredInstallPrompt: null,
    lastAutoSyncMs: 0,
    filters: {
      search: '',
      type: 'all',
      category: 'all',
      walletId: 'all',
      sort: 'date-desc',
      monthOnly: true,
      dateFrom: '',
      dateTo: ''
    }
  };

  const $ = (id) => document.getElementById(id);

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeColor(color, fallback = '#10B981') {
    return typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color) ? color : fallback;
  }

  function getBaseCurrency() {
    return (appState.data && appState.data.settings && appState.data.settings.currency) || 'EGP';
  }

  function getCurrencyLabel(code = getBaseCurrency()) {
    return CURRENCY_SYMBOLS[code] || code;
  }

  function formatMoney(amount, withSign = false, currencyCode = getBaseCurrency()) {
    const num = Number(amount) || 0;
    const symbol = getCurrencyLabel(currencyCode);
    const absFormatted = Math.abs(num).toLocaleString('en-US', {
      minimumFractionDigits: num % 1 !== 0 ? 2 : 0,
      maximumFractionDigits: 2
    });
    if (withSign && num > 0) return `+${absFormatted} ${symbol}`;
    if (num < 0) return `-${absFormatted} ${symbol}`;
    return `${absFormatted} ${symbol}`;
  }

  function formatNumberCompact(amount) {
    const num = Number(amount) || 0;
    if (Math.abs(num) >= 1000) {
      return `${(num / 1000).toFixed(num % 1000 === 0 ? 0 : 1)}k`;
    }
    return String(Math.round(num));
  }

  function getTodayDate() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function shiftMonth(ym, delta) {
    const [y, m] = ym.split('-').map(Number);
    const dt = new Date(y, m - 1 + delta, 1);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
  }

  function formatMonthArabic(ym) {
    const months = [
      'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
      'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'
    ];
    const [y, m] = ym.split('-');
    return `${months[Number(m) - 1] || m} ${y}`;
  }

  function showToast(message, tone = 'info') {
    const container = $('toastContainer');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast toast--${tone}`;
    toast.setAttribute('role', 'status');

    const textSpan = document.createElement('span');
    textSpan.textContent = message;

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'icon-btn icon-btn--sm';
    closeBtn.setAttribute('aria-label', 'إغلاق الإشعار');
    closeBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>';
    closeBtn.addEventListener('click', () => toast.remove());

    toast.appendChild(textSpan);
    toast.appendChild(closeBtn);
    container.appendChild(toast);

    setTimeout(() => {
      if (toast.parentNode) toast.remove();
    }, 4000);
  }

  async function apiRequest(url, options = {}) {
    const cloud = window.MasroufyCloud;
    if (cloud && cloud.canIntercept()) {
      return cloud.request(url, options);
    }

    const fetchOpts = {
      method: options.method || 'GET',
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {})
      },
      body: options.body ? JSON.stringify(options.body) : undefined
    };

    let res;
    try {
      res = await fetch(url, fetchOpts);
    } catch (networkErr) {
      if (cloud) {
        cloud.setStandaloneMode(true);
        return cloud.request(url, options);
      }
      throw networkErr;
    }

    let payload = null;
    const ct = res.headers.get('content-type') || '';
    if (ct.includes('application/json')) {
      payload = await res.json();
    } else if (!res.ok && cloud && res.status === 404 && url.startsWith('/api/')) {
      cloud.setStandaloneMode(true);
      return cloud.request(url, options);
    }
    if (!res.ok) {
      const msg = (payload && payload.error) ? payload.error : 'حصل خطأ أثناء تنفيذ الطلب';
      throw new Error(msg);
    }
    return payload;
  }

  function applyTheme(theme) {
    const normalized = theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', normalized);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', normalized === 'light' ? '#F6F4EF' : '#111714');
    }
    const darkBtn = $('settingsThemeDarkBtn');
    const lightBtn = $('settingsThemeLightBtn');
    if (darkBtn) darkBtn.classList.toggle('is-active', normalized === 'dark');
    if (lightBtn) lightBtn.classList.toggle('is-active', normalized === 'light');
  }

  async function setTheme(theme) {
    applyTheme(theme);
    try {
      await apiRequest('/api/settings', {
        method: 'PATCH',
        body: { theme }
      });
      if (appState.data && appState.data.settings) {
        appState.data.settings.theme = theme;
      }
      showToast(theme === 'light' ? 'تم تفعيل الوضع الفاتح' : 'تم تفعيل الوضع الداكن', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function switchView(viewName) {
    if (!VIEW_TITLES[viewName]) return;
    appState.activeView = viewName;

    document.querySelectorAll('.nav-item[data-view], .bottom-nav-btn[data-view]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.view === viewName);
    });
    document.querySelectorAll('.view').forEach((sec) => {
      sec.classList.toggle('is-active', sec.id === `view-${viewName}`);
    });

    const pageTitle = $('pageTitle');
    if (pageTitle) pageTitle.textContent = VIEW_TITLES[viewName];

    closeMobileSidebar();
  }

  function openMobileSidebar() {
    const sidebar = $('sidebar');
    const backdrop = $('sidebarBackdrop');
    if (sidebar) sidebar.classList.add('is-open');
    if (backdrop) backdrop.classList.add('is-open');
  }

  function closeMobileSidebar() {
    const sidebar = $('sidebar');
    const backdrop = $('sidebarBackdrop');
    if (sidebar) sidebar.classList.remove('is-open');
    if (backdrop) backdrop.classList.remove('is-open');
  }

  function openModal(modalId) {
    const modal = $(modalId);
    if (!modal) return;
    modal.classList.add('is-open');
    const firstInput = modal.querySelector('input:not([type="hidden"]), select, button:not(.modal-close)');
    if (firstInput) setTimeout(() => firstInput.focus(), 40);
  }

  function closeModal(modalId) {
    const modal = $(modalId);
    if (!modal) return;
    modal.classList.remove('is-open');
    if (modalId === 'confirmModal' && appState.confirmResolver) {
      const resolve = appState.confirmResolver;
      appState.confirmResolver = null;
      resolve(false);
    }
  }

  function closeTopModal() {
    const openModals = Array.from(document.querySelectorAll('.modal.is-open'));
    if (openModals.length > 0) {
      const last = openModals[openModals.length - 1];
      closeModal(last.id);
      return true;
    }
    const sidebar = $('sidebar');
    if (sidebar && sidebar.classList.contains('is-open')) {
      closeMobileSidebar();
      return true;
    }
    return false;
  }

  function askConfirm({ title = 'تأكيد الإجراء', message, okLabel = 'تأكيد', danger = true }) {
    return new Promise((resolve) => {
      appState.confirmResolver = resolve;
      $('confirmModalTitle').textContent = title;
      $('confirmModalMessage').textContent = message;
      const okBtn = $('confirmOkBtn');
      okBtn.textContent = okLabel;
      okBtn.className = danger ? 'btn btn-danger' : 'btn btn-primary';
      openModal('confirmModal');
    });
  }

  async function loadState(month = appState.selectedMonth) {
    const query = month ? `?month=${encodeURIComponent(month)}` : '';
    const state = await apiRequest(`/api/state${query}`);
    appState.data = state;
    appState.selectedMonth = state.month;
    applyTheme(state.settings.theme);
    renderAll();
  }

  function renderMonthSwitcher() {
    const select = $('monthSelect');
    if (!select || !appState.data) return;

    const months = Array.from(new Set([
      ...(appState.data.availableMonths || []),
      appState.selectedMonth
    ])).sort((a, b) => b.localeCompare(a));

    select.innerHTML = months
      .map((ym) => `<option value="${escapeHtml(ym)}">${escapeHtml(formatMonthArabic(ym))}</option>`)
      .join('');
    select.value = appState.selectedMonth;
  }

  function computeTrackingStreak(transactions) {
    if (!Array.isArray(transactions) || transactions.length === 0) return 0;
    const dates = new Set(transactions.map((t) => t.date).filter(Boolean));
    const cursor = new Date();
    const todayIso = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
    if (!dates.has(todayIso)) {
      cursor.setDate(cursor.getDate() - 1);
    }
    let streak = 0;
    for (let i = 0; i < 365; i += 1) {
      const iso = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
      if (!dates.has(iso)) break;
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
    return streak;
  }

  function renderPsychMotivation(data) {
    const badgeEl = $('psychStreakBadge');
    const msgEl = $('psychMotivationMsg');
    if (!badgeEl || !msgEl || !data) return;

    const streak = computeTrackingStreak(data.transactions);
    const { kpis } = data;
    if (streak >= 3) {
      badgeEl.textContent = `🌿 ${streak} أيام متتالية`;
      msgEl.textContent = 'عاش! استمرارك في تسجيل مصاريفك بيخليك متحكم تماماً في فلوسك.';
    } else if (streak >= 1) {
      badgeEl.textContent = `🌱 ${streak} يوم متابعة`;
      msgEl.textContent = 'خطوة جميلة! كل معاملة بتسجلها بتقربك أكتر لراحة البال آخر الشهر.';
    } else {
      badgeEl.textContent = '🌱 بداية هادئة';
      msgEl.textContent = 'اضغط على «سجّل بصوتك فوراً» أو اكتب جملة بسيطة لتسجيل أول خطوة.';
    }

    if (kpis.savingsRate >= 20 && kpis.monthIncome > 0) {
      msgEl.textContent = `أداء رائع! وفّرت ${kpis.savingsRate}% من دخلك الشهر ده — مكمل في طريق الأمان المالي.`;
    }
  }

  function renderOverview() {
    const data = appState.data;
    const { kpis, momComparison, categoryBreakdown, sixMonthSeries, insights, wallets, transactions, commitments } = data;

    const emptyBanner = $('overviewEmptyBanner');
    if (emptyBanner) {
      emptyBanner.classList.toggle('hidden', Array.isArray(transactions) && transactions.length > 0);
    }
    renderPsychMotivation(data);

    $('kpiTotalBalance').textContent = formatMoney(kpis.totalBalance);
    $('kpiMonthIncome').textContent = formatMoney(kpis.monthIncome);
    $('kpiMonthExpense').textContent = formatMoney(kpis.monthExpense);

    const netEl = $('kpiMonthNet');
    netEl.textContent = formatMoney(kpis.monthNet, true);
    netEl.classList.toggle('text-emerald', kpis.monthNet >= 0);
    netEl.classList.toggle('text-rose', kpis.monthNet < 0);

    const savingsEl = $('kpiSavingsRate');
    savingsEl.textContent = `${kpis.savingsRate}%`;
    savingsEl.classList.toggle('is-good', kpis.savingsRate >= 20);
    savingsEl.classList.toggle('is-low', kpis.savingsRate < 20);

    const momBadge = $('kpiMomBadge');
    if (momComparison.expenseChangePercent === null) {
      momBadge.textContent = `مقارنة بـ ${formatMonthArabic(momComparison.prevMonth)}: لا يوجد مصروف سابق`;
      momBadge.className = 'mom-badge tabular';
    } else if (momComparison.expenseChangePercent > 0) {
      momBadge.textContent = `▲ ${momComparison.expenseChangePercent}% عن الشهر اللي فات`;
      momBadge.className = 'mom-badge is-up tabular';
    } else if (momComparison.expenseChangePercent < 0) {
      momBadge.textContent = `▼ ${Math.abs(momComparison.expenseChangePercent)}% أقل من الشهر اللي فات`;
      momBadge.className = 'mom-badge is-down tabular';
    } else {
      momBadge.textContent = 'نفس مستوى مصاريف الشهر اللي فات';
      momBadge.className = 'mom-badge tabular';
    }

    // Safe-to-Spend Hero Card
    const cap = kpis.effectiveMonthlyCap;
    const safeDailyEl = $('safeToSpendValue');
    const safeMetaEl = $('safeToSpendMeta');
    const safeBarEl = $('safeToSpendBar');

    if (cap <= 0) {
      safeDailyEl.textContent = '—';
      safeMetaEl.textContent = 'حدّد سقفاً شهرياً من قسم الميزانيات لحساب الحد اليومي الآمن للصرف.';
      safeBarEl.style.width = '0%';
      safeBarEl.className = 'progress-fill progress-fill--ok';
    } else {
      safeDailyEl.textContent = formatMoney(kpis.safeToSpendDaily);
      const pct = Math.min(100, Math.round((kpis.monthExpense / cap) * 100));
      const rem = Math.max(0, cap - kpis.monthExpense);
      if (kpis.remainingDaysInMonth > 0) {
        safeMetaEl.textContent = `متبقي ${formatMoney(rem)} من سقف ${formatMoney(cap)} على مدار ${kpis.remainingDaysInMonth} يوم (معدل الصرف اليومي: ${formatMoney(kpis.dailyBurnRate)}).`;
      } else {
        safeMetaEl.textContent = `انتهى الشهر — صرفت ${formatMoney(kpis.monthExpense)} من أصل سقف ${formatMoney(cap)}.`;
      }
      safeBarEl.style.width = `${pct}%`;
      let statusCls = 'progress-fill--ok';
      if (kpis.monthExpense >= cap) statusCls = 'progress-fill--exceeded';
      else if (pct >= 80) statusCls = 'progress-fill--warning';
      safeBarEl.className = `progress-fill ${statusCls}`;
    }

    renderDonutChart(categoryBreakdown, kpis.monthExpense);
    renderBarChart(sixMonthSeries);
    renderInsights(insights);
    renderOverviewWallets(wallets);
    renderRecentTransactions(transactions);
    renderUpcomingCommitments(commitments);
  }

  function renderDonutChart(breakdown, totalExpense) {
    const container = $('donutChartContainer');
    const legend = $('donutLegend');
    if (!container || !legend) return;

    let tooltip = $('donutTooltip');
    if (!tooltip) {
      tooltip = document.createElement('div');
      tooltip.id = 'donutTooltip';
      tooltip.className = 'chart-tooltip hidden';
      tooltip.setAttribute('role', 'status');
    }

    container.innerHTML = '';
    container.appendChild(tooltip);

    const cx = 105;
    const cy = 105;
    const r = 74;
    const circumference = 2 * Math.PI * r;

    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 210 210');
    svg.setAttribute('aria-label', 'رسم بياني لتوزيع المصاريف');

    const bgCircle = document.createElementNS(svgNS, 'circle');
    bgCircle.setAttribute('cx', cx);
    bgCircle.setAttribute('cy', cy);
    bgCircle.setAttribute('r', r);
    bgCircle.setAttribute('fill', 'none');
    bgCircle.setAttribute('stroke', 'var(--bg-hover)');
    bgCircle.setAttribute('stroke-width', '22');
    svg.appendChild(bgCircle);

    const showTip = (item) => {
      tooltip.innerHTML = `<strong>${escapeHtml(item.label)}</strong><br>${escapeHtml(formatMoney(item.amount))} (${escapeHtml(item.percent)}%)`;
      tooltip.style.left = '50%';
      tooltip.style.top = '18px';
      tooltip.classList.remove('hidden');
      tooltip.classList.add('is-visible');
    };

    const hideTip = () => {
      tooltip.classList.add('hidden');
      tooltip.classList.remove('is-visible');
    };

    if (!breakdown || breakdown.length === 0 || totalExpense <= 0) {
      legend.innerHTML = '<div class="empty-state"><span class="empty-state-title">لا توجد مصاريف هذا الشهر</span><span class="empty-state-text">أضف معاملة مصروف لعرض التوزيع البياني.</span></div>';
    } else {
      let cumulativeOffset = 0;
      breakdown.forEach((item) => {
        const sliceLen = (item.amount / totalExpense) * circumference;
        const gap = breakdown.length > 1 ? Math.min(3, sliceLen * 0.15) : 0;
        const dashLen = Math.max(1, sliceLen - gap);

        const circle = document.createElementNS(svgNS, 'circle');
        circle.setAttribute('cx', cx);
        circle.setAttribute('cy', cy);
        circle.setAttribute('r', r);
        circle.setAttribute('fill', 'none');
        circle.setAttribute('stroke', safeColor(item.color));
        circle.setAttribute('stroke-width', '22');
        circle.setAttribute('stroke-dasharray', `${dashLen} ${circumference}`);
        circle.setAttribute('stroke-dashoffset', String(-cumulativeOffset));
        circle.setAttribute('transform', `rotate(-90 ${cx} ${cy})`);
        circle.style.cursor = 'pointer';
        circle.style.transition = 'stroke-width 150ms ease, opacity 150ms ease';

        circle.addEventListener('mouseenter', () => {
          circle.setAttribute('stroke-width', '26');
          showTip(item);
        });
        circle.addEventListener('mouseleave', () => {
          circle.setAttribute('stroke-width', '22');
          hideTip();
        });
        circle.addEventListener('click', () => showTip(item));

        svg.appendChild(circle);
        cumulativeOffset += sliceLen;
      });

      legend.innerHTML = breakdown.slice(0, 6).map((item) => `
        <div class="legend-item" data-cat="${escapeHtml(item.category)}">
          <div class="legend-label-wrap">
            <span class="legend-swatch" style="background:${safeColor(item.color)}"></span>
            <span class="legend-name">${escapeHtml(item.label)}</span>
          </div>
          <span class="legend-value tabular">${escapeHtml(item.percent)}% · ${escapeHtml(formatMoney(item.amount))}</span>
        </div>
      `).join('');

      legend.querySelectorAll('.legend-item').forEach((row) => {
        const item = breakdown.find((b) => b.category === row.dataset.cat);
        if (!item) return;
        row.addEventListener('mouseenter', () => showTip(item));
        row.addEventListener('mouseleave', hideTip);
      });
    }

    const centerLabel = document.createElementNS(svgNS, 'text');
    centerLabel.setAttribute('x', cx);
    centerLabel.setAttribute('y', cy - 6);
    centerLabel.setAttribute('text-anchor', 'middle');
    centerLabel.setAttribute('fill', 'var(--text-muted)');
    centerLabel.setAttribute('font-size', '11');
    centerLabel.setAttribute('font-weight', '600');
    centerLabel.textContent = 'إجمالي المصاريف';
    svg.appendChild(centerLabel);

    const centerVal = document.createElementNS(svgNS, 'text');
    centerVal.setAttribute('x', cx);
    centerVal.setAttribute('y', cy + 16);
    centerVal.setAttribute('text-anchor', 'middle');
    centerVal.setAttribute('fill', 'var(--text-primary)');
    centerVal.setAttribute('font-size', '15');
    centerVal.setAttribute('font-weight', '800');
    centerVal.textContent = formatMoney(totalExpense);
    svg.appendChild(centerVal);

    container.insertBefore(svg, tooltip);
  }

  function renderBarChart(series) {
    const container = $('barChartContainer');
    if (!container) return;
    container.innerHTML = '';

    const tooltip = document.createElement('div');
    tooltip.className = 'chart-tooltip hidden';
    container.appendChild(tooltip);

    const width = 560;
    const height = 225;
    const padLeft = 46;
    const padRight = 16;
    const padTop = 18;
    const padBottom = 34;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const maxVal = Math.max(
      1000,
      ...series.map((s) => Math.max(s.income, s.expense))
    );

    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.setAttribute('aria-label', 'رسم بياني للدخل والمصاريف آخر 6 شهور');

    // Grid lines
    for (let i = 0; i <= 4; i += 1) {
      const y = padTop + (plotH * i) / 4;
      const val = maxVal * (1 - i / 4);

      const line = document.createElementNS(svgNS, 'line');
      line.setAttribute('x1', padLeft);
      line.setAttribute('x2', width - padRight);
      line.setAttribute('y1', y);
      line.setAttribute('y2', y);
      line.setAttribute('stroke', 'var(--border-subtle)');
      line.setAttribute('stroke-dasharray', i === 4 ? 'none' : '3 3');
      svg.appendChild(line);

      const label = document.createElementNS(svgNS, 'text');
      label.setAttribute('x', padLeft - 6);
      label.setAttribute('y', y + 4);
      label.setAttribute('text-anchor', 'end');
      label.setAttribute('fill', 'var(--text-muted)');
      label.setAttribute('font-size', '10');
      label.textContent = formatNumberCompact(val);
      svg.appendChild(label);
    }

    const groupWidth = plotW / Math.max(1, series.length);
    const barW = Math.min(20, groupWidth * 0.26);
    const barGap = 5;

    series.forEach((item, index) => {
      const groupCenter = padLeft + groupWidth * (index + 0.5);
      const incH = Math.max(2, (item.income / maxVal) * plotH);
      const expH = Math.max(2, (item.expense / maxVal) * plotH);

      const incRect = document.createElementNS(svgNS, 'rect');
      incRect.setAttribute('x', groupCenter - barW - barGap / 2);
      incRect.setAttribute('y', padTop + plotH - incH);
      incRect.setAttribute('width', barW);
      incRect.setAttribute('height', incH);
      incRect.setAttribute('rx', '4');
      incRect.setAttribute('fill', 'var(--emerald)');
      incRect.style.cursor = 'pointer';

      const expRect = document.createElementNS(svgNS, 'rect');
      expRect.setAttribute('x', groupCenter + barGap / 2);
      expRect.setAttribute('y', padTop + plotH - expH);
      expRect.setAttribute('width', barW);
      expRect.setAttribute('height', expH);
      expRect.setAttribute('rx', '4');
      expRect.setAttribute('fill', 'var(--rose)');
      expRect.style.cursor = 'pointer';

      const showBarTip = () => {
        tooltip.innerHTML = `<strong>${escapeHtml(item.fullLabel)}</strong><br>دخل: ${escapeHtml(formatMoney(item.income))}<br>مصاريف: ${escapeHtml(formatMoney(item.expense))}`;
        tooltip.style.left = `${(groupCenter / width) * 100}%`;
        tooltip.style.top = '10px';
        tooltip.classList.remove('hidden');
        tooltip.classList.add('is-visible');
      };
      const hideBarTip = () => {
        tooltip.classList.add('hidden');
        tooltip.classList.remove('is-visible');
      };

      [incRect, expRect].forEach((el) => {
        el.addEventListener('mouseenter', showBarTip);
        el.addEventListener('mouseleave', hideBarTip);
      });

      const xLabel = document.createElementNS(svgNS, 'text');
      xLabel.setAttribute('x', groupCenter);
      xLabel.setAttribute('y', height - 10);
      xLabel.setAttribute('text-anchor', 'middle');
      xLabel.setAttribute('fill', item.month === appState.selectedMonth ? 'var(--text-primary)' : 'var(--text-secondary)');
      xLabel.setAttribute('font-size', '11');
      xLabel.setAttribute('font-weight', item.month === appState.selectedMonth ? '800' : '600');
      xLabel.textContent = item.label;

      svg.appendChild(incRect);
      svg.appendChild(expRect);
      svg.appendChild(xLabel);
    });

    container.insertBefore(svg, tooltip);
  }

  function renderInsights(insights) {
    const container = $('insightsList');
    if (!container) return;

    if (!insights || insights.length === 0) {
      container.innerHTML = '<div class="empty-state"><span class="empty-state-title">لا توجد تنبيهات حالياً</span></div>';
      return;
    }

    container.innerHTML = insights.map((ins) => `
      <div class="insight-item insight-item--${escapeHtml(ins.tone)}">
        <span class="insight-dot" aria-hidden="true"></span>
        <div>
          <strong>${escapeHtml(ins.title)}:</strong>
          <span>${escapeHtml(ins.text)}</span>
        </div>
      </div>
    `).join('');
  }

  function renderOverviewWallets(wallets) {
    const container = $('overviewWalletsList');
    if (!container) return;

    container.innerHTML = wallets.map((w) => `
      <div class="overview-wallet-row">
        <div class="legend-label-wrap">
          <span class="legend-swatch" style="background:${safeColor(w.color)}"></span>
          <div>
            <div class="wallet-name" style="font-size:0.92rem">${escapeHtml(w.name)}</div>
            <div class="wallet-type">${escapeHtml(WALLET_TYPE_LABELS[w.type] || w.type)}</div>
          </div>
        </div>
        <strong class="tabular">${escapeHtml(formatMoney(w.balance))}</strong>
      </div>
    `).join('');
  }

  function renderRecentTransactions(transactions) {
    const container = $('recentTransactionsList');
    if (!container) return;

    const monthTxs = transactions
      .filter((tx) => tx.date.startsWith(appState.selectedMonth))
      .slice(0, 5);

    if (monthTxs.length === 0) {
      container.innerHTML = '<div class="empty-state"><span class="empty-state-title">مفيش معاملات في الشهر ده</span><span class="empty-state-text">اضغط "معاملة جديدة" لتسجيل أول حركة.</span></div>';
      return;
    }

    container.innerHTML = monthTxs.map((tx) => {
      const displayTitle = tx.title || tx.note || tx.categoryLabel;
      const signPrefix = tx.type === 'income' ? '+' : (tx.type === 'expense' ? '-' : '');
      const amountClass = `tx-amount--${tx.type}`;
      return `
        <div class="compact-row">
          <div class="tx-info">
            <div class="tx-title">${escapeHtml(displayTitle)}</div>
            <div class="tx-meta">
              <span>${escapeHtml(tx.categoryLabel)}</span>
              <span>·</span>
              <span>${escapeHtml(tx.walletName)}${tx.toWalletName ? ` ← ${escapeHtml(tx.toWalletName)}` : ''}</span>
              <span>·</span>
              <span class="tabular">${escapeHtml(tx.date)}</span>
            </div>
          </div>
          <strong class="tx-amount ${amountClass} tabular">${escapeHtml(signPrefix)}${escapeHtml(formatMoney(tx.amount))}</strong>
        </div>
      `;
    }).join('');
  }

  function renderUpcomingCommitments(commitments) {
    const container = $('upcomingCommitmentsList');
    if (!container) return;

    if (!commitments || commitments.length === 0) {
      container.innerHTML = '<div class="empty-state"><span class="empty-state-title">لا توجد التزامات مسجلة</span></div>';
      return;
    }

    const sorted = [...commitments].sort((a, b) => Number(a.isPaidThisMonth) - Number(b.isPaidThisMonth) || a.dueDay - b.dueDay);

    container.innerHTML = sorted.slice(0, 5).map((c) => `
      <div class="compact-row">
        <div class="tx-info">
          <div class="tx-title">
            <span>${escapeHtml(c.name)}</span>
            <span class="badge ${c.isPaidThisMonth ? 'badge--paid' : 'badge--pending'}">${c.isPaidThisMonth ? 'مدفوع' : 'غير مدفوع'}</span>
          </div>
          <div class="tx-meta">
            <span>يوم ${escapeHtml(c.dueDay)}</span>
            <span>·</span>
            <span>${escapeHtml(c.walletName)}</span>
          </div>
        </div>
        <div class="commitment-side">
          <strong class="tabular">${escapeHtml(formatMoney(c.amount))}</strong>
          ${!c.isPaidThisMonth ? `<button type="button" class="btn btn-primary btn-sm" data-pay-commitment="${escapeHtml(c.id)}">سداد</button>` : ''}
        </div>
      </div>
    `).join('');
  }

  function populateFilterDropdowns() {
    const data = appState.data;
    const catSelect = $('txCategoryFilter');
    const walletSelect = $('txWalletFilter');

    if (catSelect) {
      const current = appState.filters.category;
      catSelect.innerHTML = '<option value="all">كل الفئات</option>' +
        data.categories.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.label)}</option>`).join('');
      catSelect.value = data.categories.some((c) => c.id === current) ? current : 'all';
    }

    if (walletSelect) {
      const current = appState.filters.walletId;
      walletSelect.innerHTML = '<option value="all">كل المحافظ</option>' +
        data.wallets.map((w) => `<option value="${escapeHtml(w.id)}">${escapeHtml(w.name)}</option>`).join('');
      walletSelect.value = data.wallets.some((w) => w.id === current) ? current : 'all';
    }
  }

  function getFilteredTransactions() {
    const list = appState.data ? appState.data.transactions : [];
    const { search, type, category, walletId, sort, monthOnly, dateFrom, dateTo } = appState.filters;
    const q = search.trim().toLowerCase();

    const filtered = list.filter((tx) => {
      if (monthOnly && !dateFrom && !dateTo && !tx.date.startsWith(appState.selectedMonth)) return false;
      if (dateFrom && tx.date < dateFrom) return false;
      if (dateTo && tx.date > dateTo) return false;
      if (type !== 'all' && tx.type !== type) return false;
      if (category !== 'all' && tx.category !== category) return false;
      if (walletId !== 'all' && tx.walletId !== walletId && tx.toWalletId !== walletId) return false;
      if (q) {
        const hay = `${tx.title || ''} ${tx.note || ''} ${tx.categoryLabel} ${tx.walletName} ${tx.toWalletName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      if (sort === 'date-asc') return a.date.localeCompare(b.date);
      if (sort === 'amount-desc') return b.amount - a.amount;
      if (sort === 'amount-asc') return a.amount - b.amount;
      return b.date.localeCompare(a.date);
    });

    return filtered;
  }

  function renderTransactionsView() {
    populateFilterDropdowns();
    const filtered = getFilteredTransactions();

    let totalInc = 0;
    let totalExp = 0;
    for (const tx of filtered) {
      if (tx.type === 'income') totalInc += tx.amount;
      if (tx.type === 'expense') totalExp += tx.amount;
    }

    $('txFilteredCount').textContent = String(filtered.length);
    $('txFilteredTotalIncome').textContent = formatMoney(totalInc);
    $('txFilteredTotalExpense').textContent = formatMoney(totalExp);

    const listEl = $('transactionsList');
    if (filtered.length === 0) {
      listEl.innerHTML = '<div class="empty-state"><span class="empty-state-title">لا توجد معاملات مطابقة للبحث</span><span class="empty-state-text">جرّب تغيير الفلاتر أو أضف معاملة جديدة.</span></div>';
      return;
    }

    listEl.innerHTML = filtered.map((tx) => {
      const displayTitle = tx.title || tx.note || tx.categoryLabel;
      const signPrefix = tx.type === 'income' ? '+' : (tx.type === 'expense' ? '-' : '⇄ ');
      const typeLabel = tx.type === 'income' ? 'دخل' : (tx.type === 'expense' ? 'مصروف' : 'تحويل');
      const walletDesc = tx.type === 'transfer' && tx.toWalletName
        ? `${tx.walletName} ← ${tx.toWalletName}`
        : tx.walletName;
      const iconSvg = tx.type === 'income'
        ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 19V5M5 12l7-7 7 7"/></svg>'
        : (tx.type === 'expense'
          ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M19 12l-7 7-7-7"/></svg>'
          : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 3l4 4-4 4M3 7h18M7 21l-4-4 4-4M21 17H3"/></svg>');

      const fxNote = tx.currency && tx.originalAmount && tx.currency !== getBaseCurrency()
        ? `<span class="badge badge--info tabular">${escapeHtml(tx.originalAmount)} ${escapeHtml(tx.currency)}</span>`
        : '';
      const receiptBtn = tx.receiptImage
        ? `<button type="button" class="tx-receipt-btn" data-view-receipt="${escapeHtml(tx.id)}" title="عرض صورة الفاتورة">فاتورة</button>`
        : '';

      return `
        <article class="tx-row">
          <div class="tx-main">
            <span class="tx-icon tx-icon--${escapeHtml(tx.type)}" aria-hidden="true">${iconSvg}</span>
            <div class="tx-info">
              <div class="tx-title">
                <span>${escapeHtml(displayTitle)}</span>
                <span class="badge badge--${escapeHtml(tx.type)}">${escapeHtml(typeLabel)}</span>
                ${tx.recurring ? '<span class="badge badge--info">متكررة</span>' : ''}
                ${fxNote}
                ${receiptBtn}
              </div>
              <div class="tx-meta">
                <span>${escapeHtml(tx.categoryLabel)}</span>
                <span>·</span>
                <span>${escapeHtml(walletDesc)}</span>
                <span>·</span>
                <span class="tabular">${escapeHtml(tx.date)}</span>
                ${tx.note && tx.title ? `<span>· ${escapeHtml(tx.note)}</span>` : ''}
              </div>
            </div>
          </div>
          <div class="tx-side">
            <strong class="tx-amount tx-amount--${escapeHtml(tx.type)} tabular">${escapeHtml(signPrefix)}${escapeHtml(formatMoney(tx.amount))}</strong>
            <div class="tx-actions">
              <button type="button" class="icon-btn icon-btn--sm" data-edit-tx="${escapeHtml(tx.id)}" aria-label="تعديل المعاملة" title="تعديل">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
              </button>
              <button type="button" class="icon-btn icon-btn--sm icon-btn--danger" data-delete-tx="${escapeHtml(tx.id)}" aria-label="حذف المعاملة" title="حذف">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>
              </button>
            </div>
          </div>
        </article>
      `;
    }).join('');
  }

  function renderWalletsView() {
    const data = appState.data;
    $('walletsTotalNetWorth').textContent = formatMoney(data.kpis.totalBalance);

    const grid = $('walletsGrid');
    grid.innerHTML = data.wallets.map((w) => `
      <article class="wallet-card" style="--wallet-color: ${safeColor(w.color)}">
        <div class="wallet-card-head">
          <div>
            <h3 class="wallet-name">${escapeHtml(w.name)}</h3>
            <span class="wallet-type">${escapeHtml(WALLET_TYPE_LABELS[w.type] || w.type)}</span>
          </div>
          <div class="tx-actions">
            <button type="button" class="icon-btn icon-btn--sm" data-edit-wallet="${escapeHtml(w.id)}" aria-label="تعديل المحفظة" title="تعديل">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
            </button>
            <button type="button" class="icon-btn icon-btn--sm icon-btn--danger" data-delete-wallet="${escapeHtml(w.id)}" aria-label="حذف المحفظة" title="حذف">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>
            </button>
          </div>
        </div>
        <div class="wallet-balance tabular">${escapeHtml(formatMoney(w.balance))}</div>
        <div class="wallet-card-foot">
          <span class="kpi-sub tabular">رصيد افتتاحي: ${escapeHtml(formatMoney(w.initialBalance))}</span>
          <span class="badge tabular">${escapeHtml(w.transactionCount)} حركة</span>
        </div>
      </article>
    `).join('');
  }

  function renderBudgetsView() {
    const data = appState.data;
    const { kpis, budgets, settings } = data;
    const cap = kpis.effectiveMonthlyCap;
    const remaining = cap > 0 ? cap - kpis.monthExpense : 0;

    $('budgetsTotalCap').textContent = cap > 0 ? formatMoney(cap) : 'غير محدد';
    $('budgetsTotalSpent').textContent = formatMoney(kpis.monthExpense);
    $('budgetsTotalRemaining').textContent = cap > 0 ? formatMoney(remaining) : '—';
    $('budgetsSafeDaily').textContent = cap > 0 ? formatMoney(kpis.safeToSpendDaily) : '—';

    const scopeSelect = $('monthlyCapScopeSelect');
    const customMonthCap = settings.monthlyCaps && settings.monthlyCaps[appState.selectedMonth];
    if (scopeSelect) {
      scopeSelect.value = customMonthCap > 0 ? 'month' : 'all';
    }
    const activeCapVal = scopeSelect && scopeSelect.value === 'month'
      ? customMonthCap
      : settings.monthlyBudgetCap;
    $('monthlyCapInput').value = activeCapVal > 0 ? String(activeCapVal) : '';

    const grid = $('budgetsGrid');
    if (budgets.length === 0) {
      grid.innerHTML = '<div class="card empty-state" style="grid-column: 1 / -1"><span class="empty-state-title">لا توجد ميزانيات فئات بعد</span><span class="empty-state-text">أضف ميزانية لفئة معينة لمتابعة استهلاكك الشهري.</span></div>';
      return;
    }

    const statusLabels = {
      ok: 'في الأمان',
      warning: 'اقتربت من الحد',
      exceeded: 'تم التجاوز'
    };

    grid.innerHTML = budgets.map((b) => {
      const clampedPct = Math.min(100, Math.max(0, b.percent));
      return `
        <article class="budget-card">
          <div class="budget-card-head">
            <div class="legend-label-wrap">
              <span class="legend-swatch" style="background:${safeColor(b.color)}"></span>
              <div>
                <h3 class="wallet-name">${escapeHtml(b.label)}</h3>
                <span class="badge badge--${escapeHtml(b.status)}">${escapeHtml(statusLabels[b.status] || b.status)} · ${escapeHtml(b.percent)}%</span>
                ${b.month ? `<span class="badge badge--info">شهر ${escapeHtml(formatMonthArabic(b.month))}</span>` : ''}
              </div>
            </div>
            <div class="tx-actions">
              <button type="button" class="icon-btn icon-btn--sm" data-edit-budget="${escapeHtml(b.id)}" aria-label="تعديل الميزانية" title="تعديل">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
              </button>
              <button type="button" class="icon-btn icon-btn--sm icon-btn--danger" data-delete-budget="${escapeHtml(b.id)}" aria-label="حذف الميزانية" title="حذف">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>
              </button>
            </div>
          </div>
          <div class="budget-amounts tabular">
            <span>المصروف: <strong>${escapeHtml(formatMoney(b.spent))}</strong></span>
            <span>الحد: <strong>${escapeHtml(formatMoney(b.limit))}</strong></span>
          </div>
          <div class="progress-track">
            <div class="budget-progress budget-progress--${escapeHtml(b.status)}" style="width:${clampedPct}%"></div>
          </div>
          <div class="kpi-sub tabular">
            ${b.remaining >= 0 ? `متبقي ${escapeHtml(formatMoney(b.remaining))}` : `تجاوز بمقدار ${escapeHtml(formatMoney(Math.abs(b.remaining)))}`}
          </div>
        </article>
      `;
    }).join('');
  }

  function renderGoalsView() {
    const data = appState.data;
    const { goals, commitments } = data;

    const totalSaved = goals.reduce((sum, g) => sum + g.savedAmount, 0);
    $('goalsTotalSaved').textContent = formatMoney(totalSaved);

    const goalsGrid = $('goalsGrid');
    if (goals.length === 0) {
      goalsGrid.innerHTML = '<div class="card empty-state" style="grid-column: 1 / -1"><span class="empty-state-title">لا توجد أهداف ادخارية بعد</span><span class="empty-state-text">حدّد هدفاً ادخارياً جديداً وتابع تقدمك نحو تحقيقه.</span></div>';
    } else {
      goalsGrid.innerHTML = goals.map((g) => `
        <article class="goal-card">
          <div class="goal-card-head">
            <div>
              <h3 class="wallet-name">${escapeHtml(g.name)}</h3>
              <span class="kpi-sub tabular">${g.deadline ? `الموعد: ${escapeHtml(g.deadline)}` : 'بدون موعد محدد'}</span>
            </div>
            <div class="tx-actions">
              <button type="button" class="icon-btn icon-btn--sm" data-edit-goal="${escapeHtml(g.id)}" aria-label="تعديل الهدف" title="تعديل">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
              </button>
              <button type="button" class="icon-btn icon-btn--sm icon-btn--danger" data-delete-goal="${escapeHtml(g.id)}" aria-label="حذف الهدف" title="حذف">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>
              </button>
            </div>
          </div>
          <div class="goal-amounts tabular">
            <span>المدخر: <strong>${escapeHtml(formatMoney(g.savedAmount))}</strong></span>
            <span>الهدف: <strong>${escapeHtml(formatMoney(g.targetAmount))}</strong></span>
          </div>
          <div class="progress-track">
            <div class="progress-fill" style="width:${Math.min(100, g.percent)}%; background:${safeColor(g.color)}"></div>
          </div>
          <div class="wallet-card-foot">
            <span class="badge ${g.completed ? 'badge--ok' : 'badge--info'} tabular">${g.completed ? 'مكتمل!' : `${escapeHtml(g.percent)}% · باقي ${escapeHtml(formatMoney(g.remaining))}`}</span>
            <button type="button" class="btn btn-primary btn-sm" data-deposit-goal="${escapeHtml(g.id)}">إيداع</button>
          </div>
        </article>
      `).join('');
    }

    const unpaidTotal = commitments
      .filter((c) => !c.isPaidThisMonth)
      .reduce((sum, c) => sum + c.amount, 0);
    $('commitmentsUnpaidTotal').textContent = formatMoney(unpaidTotal);

    const cList = $('commitmentsList');
    if (commitments.length === 0) {
      cList.innerHTML = '<div class="empty-state"><span class="empty-state-title">لا توجد التزامات شهرية</span><span class="empty-state-text">أضف الإيجار، الفواتير، أو الأقساط لتسديدها بضغطة زر.</span></div>';
    } else {
      const sorted = [...commitments].sort((a, b) => Number(a.isPaidThisMonth) - Number(b.isPaidThisMonth) || a.dueDay - b.dueDay);
      cList.innerHTML = sorted.map((c) => `
        <div class="commitment-row ${c.isPaidThisMonth ? 'is-paid' : ''}">
          <div class="commitment-main">
            <div class="commitment-day tabular">
              <span>${escapeHtml(c.dueDay)}</span>
              <span style="font-size:0.65rem;color:var(--text-muted)">يوم</span>
            </div>
            <div class="tx-info">
              <div class="tx-title">
                <span>${escapeHtml(c.name)}</span>
                <span class="badge">${escapeHtml(COMMITMENT_KIND_LABELS[c.kind] || 'التزام')}</span>
                <span class="badge ${c.isPaidThisMonth ? 'badge--paid' : 'badge--pending'}">${c.isPaidThisMonth ? 'مدفوع هذا الشهر' : 'مطلوب سداده'}</span>
              </div>
              <div class="tx-meta">
                <span>${escapeHtml(c.categoryLabel)}</span>
                <span>·</span>
                <span>${escapeHtml(c.walletName)}</span>
                ${c.note ? `<span>· ${escapeHtml(c.note)}</span>` : ''}
              </div>
            </div>
          </div>
          <div class="commitment-side">
            <strong class="commitment-amount tabular">${escapeHtml(formatMoney(c.amount))}</strong>
            ${c.isPaidThisMonth
              ? '<button type="button" class="btn btn-secondary btn-sm" disabled>تم السداد</button>'
              : `<button type="button" class="btn btn-primary btn-sm" data-pay-commitment="${escapeHtml(c.id)}">سداد الآن</button>`}
            <button type="button" class="icon-btn icon-btn--sm" data-edit-commitment="${escapeHtml(c.id)}" aria-label="تعديل الالتزام" title="تعديل">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
            </button>
            <button type="button" class="icon-btn icon-btn--sm icon-btn--danger" data-delete-commitment="${escapeHtml(c.id)}" aria-label="حذف الالتزام" title="حذف">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>
            </button>
          </div>
        </div>
      `).join('');
    }
  }

  function renderSettingsView() {
    const data = appState.data;
    const countrySel = $('settingsCountrySelect');
    if (countrySel && data.settings) {
      countrySel.value = data.settings.country || 'EG';
    }
    const currencySel = $('settingsCurrencySelect');
    if (currencySel && data.settings) {
      currencySel.value = data.settings.currency || 'EGP';
    }
    renderReminderSettings();
    renderAppLockSettings();

    const summary = $('settingsStatsSummary');
    if (!summary) return;

    summary.innerHTML = `
      <div class="stat-box">
        <span class="stat-box-label">المعاملات المسجلة</span>
        <strong class="stat-box-value">${escapeHtml(data.transactions.length)}</strong>
      </div>
      <div class="stat-box">
        <span class="stat-box-label">المحافظ والحسابات</span>
        <strong class="stat-box-value">${escapeHtml(data.wallets.length)}</strong>
      </div>
      <div class="stat-box">
        <span class="stat-box-label">الميزانيات</span>
        <strong class="stat-box-value">${escapeHtml(data.budgets.length)}</strong>
      </div>
      <div class="stat-box">
        <span class="stat-box-label">الأهداف والالتزامات</span>
        <strong class="stat-box-value">${escapeHtml(data.goals.length + data.commitments.length)}</strong>
      </div>
    `;
  }

  function renderAll() {
    if (!appState.data) return;
    renderMonthSwitcher();
    renderOverview();
    renderTransactionsView();
    renderWalletsView();
    renderBudgetsView();
    renderGoalsView();
    renderSettingsView();
  }

  // ==================== Modal Helpers ====================
  function populateTxCategoryOptions(type, selectedCategory = '') {
    const select = $('txCategorySelect');
    const cats = (appState.data ? appState.data.categories : []).filter((c) => c.type === type);
    select.innerHTML = cats.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.label)}</option>`).join('');
    if (selectedCategory && cats.some((c) => c.id === selectedCategory)) {
      select.value = selectedCategory;
    }
  }

  function populateWalletSelect(selectId, selectedId = '') {
    const select = $(selectId);
    const wallets = appState.data ? appState.data.wallets : [];
    select.innerHTML = wallets.map((w) => `<option value="${escapeHtml(w.id)}">${escapeHtml(w.name)} (${escapeHtml(formatMoney(w.balance))})</option>`).join('');
    if (selectedId && wallets.some((w) => w.id === selectedId)) {
      select.value = selectedId;
    }
  }

  function setTxModalType(type) {
    $('txTypeInput').value = type;
    document.querySelectorAll('.tx-type-btn[data-tx-type]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.txType === type);
    });

    const isTransfer = type === 'transfer';
    $('txCategoryGroup').classList.toggle('hidden', isTransfer);
    $('txToWalletGroup').classList.toggle('hidden', !isTransfer);
    $('txWalletLabel').textContent = isTransfer ? 'من المحفظة' : 'المحفظة';

    populateTxCategoryOptions(type);

    if (isTransfer && appState.data && appState.data.wallets.length > 1) {
      const fromVal = $('txWalletSelect').value;
      const other = appState.data.wallets.find((w) => w.id !== fromVal);
      if (other && $('txToWalletSelect').value === fromVal) {
        $('txToWalletSelect').value = other.id;
      }
    }
  }

  function updateTxCurrencyPreview() {
    const base = getBaseCurrency();
    const curEl = $('txCurrencySelect');
    const rateGroup = $('txExchangeRateGroup');
    const rateInput = $('txExchangeRateInput');
    const hintEl = $('txConvertedHint');
    if (!curEl || !rateGroup) return;

    const selectedCur = curEl.value || base;
    const isForeign = selectedCur !== base;
    rateGroup.classList.toggle('hidden', !isForeign);
    if (!isForeign) return;

    if (!rateInput.value || Number(rateInput.value) <= 0) {
      const rateFrom = DEFAULT_RATES_TO_EGP[selectedCur] || 1;
      const rateBase = DEFAULT_RATES_TO_EGP[base] || 1;
      rateInput.value = String(Math.round((rateFrom / rateBase) * 10000) / 10000);
    }
    const rawAmt = Number($('txAmountInput').value) || 0;
    const rate = Number(rateInput.value) || 1;
    const converted = Math.round(rawAmt * rate * 100) / 100;
    if (hintEl) {
      hintEl.textContent = rawAmt > 0 ? `المعادل: ${formatMoney(converted)}` : '';
    }
  }

  function setTxReceiptPreview(dataUrl) {
    appState.pendingReceiptDataUrl = dataUrl || null;
    const wrap = $('txReceiptPreviewWrap');
    const img = $('txReceiptPreviewImg');
    if (!wrap || !img) return;
    if (dataUrl) {
      img.src = dataUrl;
      wrap.classList.remove('hidden');
    } else {
      img.removeAttribute('src');
      wrap.classList.add('hidden');
    }
  }

  function openTxModal({ tx = null, defaultType = 'expense' } = {}) {
    $('txFormError').textContent = '';
    const wallets = appState.data ? appState.data.wallets : [];
    const baseCur = getBaseCurrency();
    populateWalletSelect('txWalletSelect', tx ? tx.walletId : (wallets[0] && wallets[0].id));
    populateWalletSelect('txToWalletSelect', tx && tx.toWalletId ? tx.toWalletId : (wallets[1] && wallets[1].id));

    if (tx) {
      $('txModalTitle').textContent = 'تعديل المعاملة';
      $('txIdInput').value = tx.id;
      setTxModalType(tx.type);
      populateTxCategoryOptions(tx.type, tx.category);
      $('txTitleInput').value = tx.title || tx.note || '';
      $('txCurrencySelect').value = tx.currency || baseCur;
      $('txExchangeRateInput').value = tx.exchangeRate ? String(tx.exchangeRate) : '';
      $('txAmountInput').value = String(tx.originalAmount && tx.currency && tx.currency !== baseCur ? tx.originalAmount : tx.amount);
      $('txDateInput').value = tx.date;
      $('txNoteInput').value = tx.note || '';
      $('txRecurringInput').checked = Boolean(tx.recurring);
      setTxReceiptPreview(tx.receiptImage || null);
    } else {
      $('txModalTitle').textContent = defaultType === 'transfer' ? 'تحويل بين محفظتين' : 'إضافة معاملة';
      $('txIdInput').value = '';
      setTxModalType(defaultType);
      $('txTitleInput').value = '';
      $('txCurrencySelect').value = baseCur;
      $('txExchangeRateInput').value = '';
      $('txAmountInput').value = '';
      $('txDateInput').value = getTodayDate();
      $('txNoteInput').value = '';
      $('txRecurringInput').checked = false;
      setTxReceiptPreview(null);
    }
    updateTxCurrencyPreview();
    const moreDetails = $('txMoreDetails');
    if (moreDetails) {
      const hasExtra = Boolean(tx && ((tx.currency && tx.currency !== baseCur) || tx.receiptImage || tx.note || tx.recurring));
      moreDetails.open = hasExtra;
    }

    openModal('txModal');
  }

  function openWalletModal(wallet = null) {
    $('walletFormError').textContent = '';
    if (wallet) {
      $('walletModalTitle').textContent = 'تعديل المحفظة';
      $('walletIdInput').value = wallet.id;
      $('walletNameInput').value = wallet.name;
      const typeMap = { mobile_wallet: 'ewallet', instapay: 'bank', credit: 'card' };
      const mappedType = typeMap[wallet.type] || wallet.type;
      const select = $('walletTypeSelect');
      select.value = Array.from(select.options).some((o) => o.value === mappedType) ? mappedType : 'cash';
      $('walletInitialBalanceInput').value = String(wallet.initialBalance || 0);
      $('walletColorInput').value = safeColor(wallet.color, '#10B981');
    } else {
      $('walletModalTitle').textContent = 'إضافة محفظة';
      $('walletIdInput').value = '';
      $('walletNameInput').value = '';
      $('walletTypeSelect').value = 'cash';
      $('walletInitialBalanceInput').value = '0';
      $('walletColorInput').value = '#10B981';
    }
    openModal('walletModal');
  }

  function openBudgetModal(budget = null) {
    $('budgetFormError').textContent = '';
    const expenseCats = (appState.data ? appState.data.categories : []).filter((c) => c.type === 'expense');
    const select = $('budgetCategorySelect');
    select.innerHTML = expenseCats.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.label)}</option>`).join('');

    if (budget) {
      $('budgetModalTitle').textContent = 'تعديل الميزانية';
      $('budgetIdInput').value = budget.id;
      select.value = budget.category;
      $('budgetLimitInput').value = String(budget.limit);
      if ($('budgetScopeSelect')) {
        $('budgetScopeSelect').value = budget.month ? 'month' : 'all';
      }
    } else {
      $('budgetModalTitle').textContent = 'تحديد ميزانية فئة';
      $('budgetIdInput').value = '';
      $('budgetLimitInput').value = '';
      if ($('budgetScopeSelect')) {
        $('budgetScopeSelect').value = 'all';
      }
    }
    openModal('budgetModal');
  }

  function openGoalModal(goal = null) {
    $('goalFormError').textContent = '';
    if (goal) {
      $('goalModalTitle').textContent = 'تعديل الهدف الادخاري';
      $('goalIdInput').value = goal.id;
      $('goalNameInput').value = goal.name;
      $('goalTargetInput').value = String(goal.targetAmount);
      $('goalSavedInput').value = String(goal.savedAmount);
      $('goalDeadlineInput').value = goal.deadline || '';
      $('goalColorInput').value = safeColor(goal.color, '#38BDF8');
    } else {
      $('goalModalTitle').textContent = 'هدف ادخار جديد';
      $('goalIdInput').value = '';
      $('goalNameInput').value = '';
      $('goalTargetInput').value = '';
      $('goalSavedInput').value = '0';
      $('goalDeadlineInput').value = '';
      $('goalColorInput').value = '#38BDF8';
    }
    openModal('goalModal');
  }

  function openGoalDepositModal(goal) {
    $('goalDepositFormError').textContent = '';
    $('goalDepositTitle').textContent = `إيداع في: ${goal.name}`;
    $('goalDepositIdInput').value = goal.id;
    $('goalDepositAmountInput').value = '';
    $('goalDepositDateInput').value = getTodayDate();
    $('goalDepositNoteInput').value = '';
    populateWalletSelect('goalDepositWalletSelect');
    openModal('goalDepositModal');
  }

  function openCommitmentModal(commitment = null) {
    $('commitmentFormError').textContent = '';
    const expenseCats = (appState.data ? appState.data.categories : []).filter((c) => c.type === 'expense');
    $('commitmentCategorySelect').innerHTML = expenseCats
      .map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.label)}</option>`)
      .join('');
    populateWalletSelect('commitmentWalletSelect');

    if (commitment) {
      $('commitmentModalTitle').textContent = 'تعديل الالتزام';
      $('commitmentIdInput').value = commitment.id;
      $('commitmentTitleInput').value = commitment.name;
      $('commitmentAmountInput').value = String(commitment.amount);
      $('commitmentDueDayInput').value = String(commitment.dueDay);
      $('commitmentKindSelect').value = commitment.kind || 'bill';
      $('commitmentCategorySelect').value = commitment.category;
      $('commitmentWalletSelect').value = commitment.walletId;
      $('commitmentNoteInput').value = commitment.note || '';
    } else {
      $('commitmentModalTitle').textContent = 'إضافة التزام شهري';
      $('commitmentIdInput').value = '';
      $('commitmentTitleInput').value = '';
      $('commitmentAmountInput').value = '';
      $('commitmentDueDayInput').value = '1';
      $('commitmentKindSelect').value = 'bill';
      $('commitmentCategorySelect').value = 'bills';
      $('commitmentNoteInput').value = '';
    }
    openModal('commitmentModal');
  }

  // ==================== CSV Export (BOM + Formula Guard) ====================
  function escapeCsvCell(value) {
    let str = String(value == null ? '' : value);
    if (/^[=+\-@\t\r]/.test(str)) {
      str = `'${str}`;
    }
    if (/[",\n\r]/.test(str)) {
      str = `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function exportTransactionsCsv(rows, filename) {
    const baseCur = getBaseCurrency();
    const headers = ['التاريخ', 'النوع', 'الوصف', 'الفئة', 'المحفظة', 'إلى محفظة', `المبلغ (${baseCur})`, 'المبلغ الأصلي', 'العملة', 'ملاحظة'];
    const typeLabels = { expense: 'مصروف', income: 'دخل', transfer: 'تحويل' };

    const lines = [
      headers.map(escapeCsvCell).join(','),
      ...rows.map((tx) => [
        tx.date,
        typeLabels[tx.type] || tx.type,
        tx.title || tx.note || tx.categoryLabel,
        tx.categoryLabel,
        tx.walletName,
        tx.toWalletName || '',
        tx.amount,
        tx.originalAmount || tx.amount,
        tx.currency || baseCur,
        tx.note || ''
      ].map(escapeCsvCell).join(','))
    ];

    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('تم تصدير ملف CSV بنجاح', 'success');
  }

  function escapeXml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function exportTransactionsExcel(rows, filename) {
    const baseCur = getBaseCurrency();
    const typeLabels = { expense: 'مصروف', income: 'دخل', transfer: 'تحويل' };
    const headerCells = ['التاريخ', 'النوع', 'الوصف', 'الفئة', 'المحفظة', 'إلى محفظة', `المبلغ (${baseCur})`, 'العملة الأصلية', 'ملاحظة']
      .map((h) => `<Cell ss:StyleID="hdr"><Data ss:Type="String">${escapeXml(h)}</Data></Cell>`).join('');

    const bodyRows = rows.map((tx) => {
      const cells = [
        `<Cell><Data ss:Type="String">${escapeXml(tx.date)}</Data></Cell>`,
        `<Cell><Data ss:Type="String">${escapeXml(typeLabels[tx.type] || tx.type)}</Data></Cell>`,
        `<Cell><Data ss:Type="String">${escapeXml(tx.title || tx.note || tx.categoryLabel)}</Data></Cell>`,
        `<Cell><Data ss:Type="String">${escapeXml(tx.categoryLabel)}</Data></Cell>`,
        `<Cell><Data ss:Type="String">${escapeXml(tx.walletName)}</Data></Cell>`,
        `<Cell><Data ss:Type="String">${escapeXml(tx.toWalletName || '')}</Data></Cell>`,
        `<Cell><Data ss:Type="Number">${Number(tx.amount) || 0}</Data></Cell>`,
        `<Cell><Data ss:Type="String">${escapeXml(tx.originalAmount ? `${tx.originalAmount} ${tx.currency || baseCur}` : baseCur)}</Data></Cell>`,
        `<Cell><Data ss:Type="String">${escapeXml(tx.note || '')}</Data></Cell>`
      ].join('');
      return `<Row>${cells}</Row>`;
    }).join('');

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="hdr"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#2D6A4F" ss:Pattern="Solid"/></Style>
 </Styles>
 <Worksheet ss:Name="Masroufy" ss:RightToLeft="1">
  <Table>
   <Row>${headerCells}</Row>
   ${bodyRows}
  </Table>
 </Worksheet>
</Workbook>`;

    const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('تم تصدير ملف Excel بنجاح', 'success');
  }

  function exportMonthlyPdfReport() {
    const sheet = $('printReportSheet');
    if (!sheet || !appState.data) return;
    const { kpis, categoryBreakdown, wallets } = appState.data;
    const rows = getFilteredTransactions();
    const typeLabels = { expense: 'مصروف', income: 'دخل', transfer: 'تحويل' };

    sheet.innerHTML = `
      <div class="print-report-header">
        <div>
          <h1 style="margin:0;color:#2D6A4F;">تقرير مصروفي المالي — ${escapeHtml(formatMonthArabic(appState.selectedMonth))}</h1>
          <p style="margin:4px 0 0;color:#4B5D52;">تاريخ التصدير: ${escapeHtml(getTodayDate())}</p>
        </div>
        <strong>مصروفي</strong>
      </div>
      <div class="print-kpi-grid">
        <div class="print-kpi-box"><div>إجمالي الرصيد</div><strong>${escapeHtml(formatMoney(kpis.totalBalance))}</strong></div>
        <div class="print-kpi-box"><div>دخل الشهر</div><strong>${escapeHtml(formatMoney(kpis.monthIncome))}</strong></div>
        <div class="print-kpi-box"><div>مصاريف الشهر</div><strong>${escapeHtml(formatMoney(kpis.monthExpense))}</strong></div>
        <div class="print-kpi-box"><div>صافي الشهر</div><strong>${escapeHtml(formatMoney(kpis.monthNet, true))}</strong></div>
      </div>
      <h3>توزيع المصروفات حسب الفئة</h3>
      <table class="print-table">
        <thead><tr><th>الفئة</th><th>المبلغ</th><th>النسبة</th></tr></thead>
        <tbody>${categoryBreakdown.map((c) => `<tr><td>${escapeHtml(c.label)}</td><td>${escapeHtml(formatMoney(c.amount))}</td><td>${escapeHtml(c.percent)}%</td></tr>`).join('') || '<tr><td colspan="3">لا توجد مصاريف</td></tr>'}</tbody>
      </table>
      <h3>المحافظ</h3>
      <table class="print-table">
        <thead><tr><th>المحفظة</th><th>الرصيد الحالي</th></tr></thead>
        <tbody>${wallets.map((w) => `<tr><td>${escapeHtml(w.name)}</td><td>${escapeHtml(formatMoney(w.balance))}</td></tr>`).join('')}</tbody>
      </table>
      <h3>سجل المعاملات (${rows.length})</h3>
      <table class="print-table">
        <thead><tr><th>التاريخ</th><th>النوع</th><th>الوصف</th><th>الفئة</th><th>المحفظة</th><th>المبلغ</th></tr></thead>
        <tbody>${rows.map((tx) => `<tr><td>${escapeHtml(tx.date)}</td><td>${escapeHtml(typeLabels[tx.type] || tx.type)}</td><td>${escapeHtml(tx.title || tx.note || tx.categoryLabel)}</td><td>${escapeHtml(tx.categoryLabel)}</td><td>${escapeHtml(tx.walletName)}</td><td>${escapeHtml(formatMoney(tx.amount))}</td></tr>`).join('') || '<tr><td colspan="6">لا توجد معاملات</td></tr>'}</tbody>
      </table>
    `;
    window.print();
  }

  // ==================== Event Bindings ====================
  function bindNavigationAndShell() {
    document.querySelectorAll('.nav-item[data-view], .bottom-nav-btn[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });
    if ($('bottomAddTxBtn')) {
      $('bottomAddTxBtn').addEventListener('click', () => openTxModal());
    }

    document.querySelectorAll('[data-go-view]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        switchView(el.dataset.goView);
      });
    });

    $('mobileMenuBtn').addEventListener('click', openMobileSidebar);
    $('closeSidebarBtn').addEventListener('click', closeMobileSidebar);
    $('sidebarBackdrop').addEventListener('click', closeMobileSidebar);

    $('prevMonthBtn').addEventListener('click', () => {
      loadState(shiftMonth(appState.selectedMonth, -1)).catch((err) => showToast(err.message, 'error'));
    });

    $('nextMonthBtn').addEventListener('click', () => {
      loadState(shiftMonth(appState.selectedMonth, 1)).catch((err) => showToast(err.message, 'error'));
    });

    $('monthSelect').addEventListener('change', (e) => {
      loadState(e.target.value).catch((err) => showToast(err.message, 'error'));
    });

    $('themeToggleBtn').addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme');
      setTheme(current === 'light' ? 'dark' : 'light');
    });

    $('settingsThemeDarkBtn').addEventListener('click', () => setTheme('dark'));
    $('settingsThemeLightBtn').addEventListener('click', () => setTheme('light'));

    $('quickAddTxBtn').addEventListener('click', () => openTxModal());
    $('addTxBtn').addEventListener('click', () => openTxModal());
    $('quickTransferBtn').addEventListener('click', () => openTxModal({ defaultType: 'transfer' }));
    $('addWalletBtn').addEventListener('click', () => openWalletModal());
    $('addBudgetBtn').addEventListener('click', () => openBudgetModal());
    $('addGoalBtn').addEventListener('click', () => openGoalModal());
    $('addCommitmentBtn').addEventListener('click', () => openCommitmentModal());

    // Modal closers
    document.querySelectorAll('[data-close-modal]').forEach((el) => {
      el.addEventListener('click', () => {
        const modal = el.closest('.modal');
        if (modal) closeModal(modal.id);
      });
    });

    $('confirmOkBtn').addEventListener('click', () => {
      const resolve = appState.confirmResolver;
      appState.confirmResolver = null;
      $('confirmModal').classList.remove('is-open');
      if (resolve) resolve(true);
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeTopModal();
        return;
      }

      if ((e.key === 'n' || e.key === 'N') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const tag = document.activeElement ? document.activeElement.tagName : '';
        const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' ||
          (document.activeElement && document.activeElement.isContentEditable);
        const anyModalOpen = Boolean(document.querySelector('.modal.is-open'));
        if (!isTyping && !anyModalOpen) {
          e.preventDefault();
          openTxModal();
        }
      }
    });
  }

  function bindFiltersAndSettings() {
    $('txSearchInput').addEventListener('input', (e) => {
      appState.filters.search = e.target.value;
      renderTransactionsView();
    });

    $('txTypeFilter').addEventListener('change', (e) => {
      appState.filters.type = e.target.value;
      renderTransactionsView();
    });

    $('txCategoryFilter').addEventListener('change', (e) => {
      appState.filters.category = e.target.value;
      renderTransactionsView();
    });

    $('txWalletFilter').addEventListener('change', (e) => {
      appState.filters.walletId = e.target.value;
      renderTransactionsView();
    });

    $('txSortSelect').addEventListener('change', (e) => {
      appState.filters.sort = e.target.value;
      renderTransactionsView();
    });

    $('txMonthOnlyToggle').addEventListener('change', (e) => {
      appState.filters.monthOnly = e.target.checked;
      renderTransactionsView();
    });

    if ($('txDateFromFilter')) {
      $('txDateFromFilter').addEventListener('change', (e) => {
        appState.filters.dateFrom = e.target.value;
        renderTransactionsView();
      });
    }

    if ($('txDateToFilter')) {
      $('txDateToFilter').addEventListener('change', (e) => {
        appState.filters.dateTo = e.target.value;
        renderTransactionsView();
      });
    }

    $('txResetFiltersBtn').addEventListener('click', () => {
      appState.filters = {
        search: '',
        type: 'all',
        category: 'all',
        walletId: 'all',
        sort: 'date-desc',
        monthOnly: true,
        dateFrom: '',
        dateTo: ''
      };
      $('txSearchInput').value = '';
      $('txTypeFilter').value = 'all';
      $('txCategoryFilter').value = 'all';
      $('txWalletFilter').value = 'all';
      $('txSortSelect').value = 'date-desc';
      $('txMonthOnlyToggle').checked = true;
      if ($('txDateFromFilter')) $('txDateFromFilter').value = '';
      if ($('txDateToFilter')) $('txDateToFilter').value = '';
      renderTransactionsView();
    });

    $('exportCsvBtn').addEventListener('click', () => {
      const rows = getFilteredTransactions();
      exportTransactionsCsv(rows, `masroufy-transactions-${appState.selectedMonth}.csv`);
    });

    if ($('exportExcelBtn')) {
      $('exportExcelBtn').addEventListener('click', () => {
        const rows = getFilteredTransactions();
        exportTransactionsExcel(rows, `masroufy-transactions-${appState.selectedMonth}.xls`);
      });
    }

    if ($('exportPdfBtn')) {
      $('exportPdfBtn').addEventListener('click', exportMonthlyPdfReport);
    }

    $('exportAllCsvBtn').addEventListener('click', () => {
      const rows = appState.data ? appState.data.transactions : [];
      exportTransactionsCsv(rows, `masroufy-all-transactions-${getTodayDate()}.csv`);
    });

    if ($('exportExcelSettingsBtn')) {
      $('exportExcelSettingsBtn').addEventListener('click', () => {
        const rows = appState.data ? appState.data.transactions : [];
        exportTransactionsExcel(rows, `masroufy-all-transactions-${getTodayDate()}.xls`);
      });
    }

    if ($('exportPdfSettingsBtn')) {
      $('exportPdfSettingsBtn').addEventListener('click', exportMonthlyPdfReport);
    }

    if ($('settingsCountrySelect')) {
      $('settingsCountrySelect').addEventListener('change', async (e) => {
        const country = e.target.value;
        const currency = COUNTRY_TO_CURRENCY[country] || 'EGP';
        try {
          await apiRequest('/api/settings', { method: 'PATCH', body: { country, currency } });
          await loadState();
          showToast(`تم ضبط الدولة وتحديث العملة تلقائياً إلى ${getCurrencyLabel(currency)} (${currency})`, 'success');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    }

    if ($('settingsCurrencySelect')) {
      $('settingsCurrencySelect').addEventListener('change', async (e) => {
        try {
          await apiRequest('/api/settings', { method: 'PATCH', body: { currency: e.target.value } });
          await loadState();
          showToast('تم تحديث العملة الأساسية للتقارير', 'success');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    }

    $('monthlyCapForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const val = Number($('monthlyCapInput').value);
      if (!Number.isFinite(val) || val < 0) {
        showToast('اكتب رقماً صحيحاً للسقف الشهري', 'error');
        return;
      }
      const scope = $('monthlyCapScopeSelect') ? $('monthlyCapScopeSelect').value : 'all';
      const body = scope === 'month'
        ? { monthCapUpdate: { month: appState.selectedMonth, limit: val } }
        : { monthlyBudgetCap: val };
      try {
        await apiRequest('/api/settings', {
          method: 'PATCH',
          body
        });
        await loadState();
        showToast(scope === 'month' ? 'تم تخصيص سقف الشهر المحدد بنجاح' : 'تم حفظ السقف الشهري العام بنجاح', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    $('exportJsonBtn').addEventListener('click', async () => {
      const cloud = window.MasroufyCloud;
      if (cloud && cloud.canIntercept()) {
        try {
          const rawVault = await cloud.request('/api/backup/export');
          const blob = new Blob([JSON.stringify(rawVault, null, 2)], {
            type: 'application/json;charset=utf-8;'
          });
          const dlUrl = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = dlUrl;
          a.download = `masroufy-backup-${getTodayDate()}.json`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(dlUrl);
          showToast('تم تصدير النسخة الاحتياطية JSON بنجاح', 'success');
        } catch (err) {
          showToast(err.message || 'تعذر تصدير النسخة الاحتياطية', 'error');
        }
        return;
      }
      window.location.href = '/api/backup/export';
    });

    $('importJsonTriggerBtn').addEventListener('click', () => {
      $('importJsonInput').click();
    });

    $('importJsonInput').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;

      try {
        const text = await file.text();
        let parsed;
        try {
          parsed = JSON.parse(text);
        } catch {
          throw new Error('ملف النسخة الاحتياطية مش بصيغة JSON سليمة');
        }
        await apiRequest('/api/backup/import', {
          method: 'POST',
          body: parsed
        });
        await loadState();
        showToast('تم استيراد النسخة الاحتياطية بنجاح', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    $('resetDemoBtn').addEventListener('click', async () => {
      const confirmed = await askConfirm({
        title: 'استعادة البيانات التجريبية',
        message: 'سيتم استبدال البيانات الحالية ببيانات مصرية تجريبية جاهزة. هل تريد المتابعة؟',
        okLabel: 'استعادة التجريبية',
        danger: false
      });
      if (!confirmed) return;

      try {
        await apiRequest('/api/reset', { method: 'POST', body: { mode: 'demo' } });
        await loadState();
        showToast('تم تحميل البيانات التجريبية بنجاح', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    $('resetEmptyBtn').addEventListener('click', async () => {
      const confirmed = await askConfirm({
        title: 'مسح كل البيانات',
        message: 'تحذير: سيتم مسح كل المعاملات والميزانيات والأهداف والالتزامات والبدء من الصفر. هل أنت متأكد؟',
        okLabel: 'مسح والبدء من الصفر',
        danger: true
      });
      if (!confirmed) return;

      try {
        await apiRequest('/api/reset', { method: 'POST', body: { mode: 'empty' } });
        await loadState();
        showToast('تم تصفير البيانات بنجاح', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  function bindForms() {
    document.querySelectorAll('.tx-type-btn[data-tx-type]').forEach((btn) => {
      btn.addEventListener('click', () => setTxModalType(btn.dataset.txType));
    });

    $('txForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = $('txFormError');
      errEl.textContent = '';

      const id = $('txIdInput').value;
      const type = $('txTypeInput').value;
      const title = $('txTitleInput').value.trim();
      const rawAmount = Number($('txAmountInput').value);
      const date = $('txDateInput').value;
      const category = type === 'transfer' ? 'transfer' : $('txCategorySelect').value;
      const walletId = $('txWalletSelect').value;
      const toWalletId = type === 'transfer' ? $('txToWalletSelect').value : null;
      const note = $('txNoteInput').value.trim();
      const recurring = $('txRecurringInput').checked;

      if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
        errEl.textContent = 'اكتب مبلغاً أكبر من صفر';
        return;
      }
      if (!date) {
        errEl.textContent = 'اختر تاريخ المعاملة';
        return;
      }

      const baseCur = getBaseCurrency();
      const txCur = ($('txCurrencySelect') && $('txCurrencySelect').value) || baseCur;
      const isForeign = txCur !== baseCur;
      const rate = isForeign ? Number($('txExchangeRateInput').value) : 1;
      if (isForeign && (!Number.isFinite(rate) || rate <= 0)) {
        errEl.textContent = 'اكتب سعر صرف صحيح للعملة';
        return;
      }
      const amount = isForeign ? Math.round(rawAmount * rate * 100) / 100 : rawAmount;
      const payload = {
        type,
        amount,
        category,
        walletId,
        toWalletId,
        date,
        title,
        note,
        recurring,
        currency: txCur,
        originalAmount: isForeign ? rawAmount : null,
        exchangeRate: isForeign ? rate : null,
        receiptImage: appState.pendingReceiptDataUrl || null
      };

      const submitBtn = $('txSubmitBtn');
      submitBtn.disabled = true;
      try {
        await apiRequest(id ? `/api/transactions/${encodeURIComponent(id)}` : '/api/transactions', {
          method: id ? 'PUT' : 'POST',
          body: payload
        });
        closeModal('txModal');
        await loadState(date.slice(0, 7));
        showToast(id ? 'تم تعديل المعاملة بنجاح' : 'تمت إضافة المعاملة بنجاح', 'success');

        if (type === 'expense' && appState.data) {
          const hitBudget = (appState.data.budgets || []).find((b) => b.category === category);
          if (hitBudget && hitBudget.status === 'exceeded') {
            showToast(`تنبيه: تجاوزت ميزانية ${hitBudget.label} (${hitBudget.percent}%)!`, 'error');
          } else if (hitBudget && hitBudget.status === 'warning') {
            showToast(`تنبيه: اقتربت من حد ميزانية ${hitBudget.label} (${hitBudget.percent}%)`, 'info');
          } else if (appState.data.kpis.effectiveMonthlyCap > 0 && appState.data.kpis.monthExpense > appState.data.kpis.effectiveMonthlyCap) {
            showToast('تنبيه: مصاريف الشهر تجاوزت السقف الشهري المحدد!', 'error');
          }
          checkDailyReminder();
        }
      } catch (err) {
        errEl.textContent = err.message;
      } finally {
        submitBtn.disabled = false;
      }
    });

    $('walletForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = $('walletFormError');
      errEl.textContent = '';

      const id = $('walletIdInput').value;
      const name = $('walletNameInput').value.trim();
      const type = $('walletTypeSelect').value;
      const initialBalance = Number($('walletInitialBalanceInput').value || 0);
      const color = $('walletColorInput').value;

      if (!name) {
        errEl.textContent = 'اسم المحفظة مطلوب';
        return;
      }

      const submitBtn = $('walletSubmitBtn');
      submitBtn.disabled = true;
      try {
        await apiRequest(id ? `/api/wallets/${encodeURIComponent(id)}` : '/api/wallets', {
          method: id ? 'PUT' : 'POST',
          body: { name, type, initialBalance, color }
        });
        closeModal('walletModal');
        await loadState();
        showToast(id ? 'تم تحديث المحفظة' : 'تمت إضافة المحفظة', 'success');
      } catch (err) {
        errEl.textContent = err.message;
      } finally {
        submitBtn.disabled = false;
      }
    });

    $('budgetForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = $('budgetFormError');
      errEl.textContent = '';

      const id = $('budgetIdInput').value;
      const category = $('budgetCategorySelect').value;
      const limit = Number($('budgetLimitInput').value);
      const scope = $('budgetScopeSelect') ? $('budgetScopeSelect').value : 'all';
      const month = scope === 'month' ? appState.selectedMonth : null;

      if (!Number.isFinite(limit) || limit <= 0) {
        errEl.textContent = 'اكتب حداً شهرياً أكبر من صفر';
        return;
      }

      const submitBtn = $('budgetSubmitBtn');
      submitBtn.disabled = true;
      try {
        await apiRequest(id ? `/api/budgets/${encodeURIComponent(id)}` : '/api/budgets', {
          method: id ? 'PUT' : 'POST',
          body: { category, limit, month }
        });
        closeModal('budgetModal');
        await loadState();
        showToast('تم حفظ الميزانية بنجاح', 'success');
      } catch (err) {
        errEl.textContent = err.message;
      } finally {
        submitBtn.disabled = false;
      }
    });

    $('goalForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = $('goalFormError');
      errEl.textContent = '';

      const id = $('goalIdInput').value;
      const name = $('goalNameInput').value.trim();
      const targetAmount = Number($('goalTargetInput').value);
      const savedAmount = Number($('goalSavedInput').value || 0);
      const deadline = $('goalDeadlineInput').value || null;
      const color = $('goalColorInput').value;

      if (!name) {
        errEl.textContent = 'اسم الهدف مطلوب';
        return;
      }

      const submitBtn = $('goalSubmitBtn');
      submitBtn.disabled = true;
      try {
        await apiRequest(id ? `/api/goals/${encodeURIComponent(id)}` : '/api/goals', {
          method: id ? 'PUT' : 'POST',
          body: { name, targetAmount, savedAmount, deadline, color }
        });
        closeModal('goalModal');
        await loadState();
        showToast(id ? 'تم تحديث الهدف الادخاري' : 'تمت إضافة الهدف الادخاري', 'success');
      } catch (err) {
        errEl.textContent = err.message;
      } finally {
        submitBtn.disabled = false;
      }
    });

    $('goalDepositForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = $('goalDepositFormError');
      errEl.textContent = '';

      const goalId = $('goalDepositIdInput').value;
      const amount = Number($('goalDepositAmountInput').value);
      const date = $('goalDepositDateInput').value;
      const walletId = $('goalDepositWalletSelect').value;
      const note = $('goalDepositNoteInput').value.trim();

      if (!Number.isFinite(amount) || amount <= 0) {
        errEl.textContent = 'اكتب مبلغ إيداع أكبر من صفر';
        return;
      }

      const submitBtn = $('goalDepositSubmitBtn');
      submitBtn.disabled = true;
      try {
        await apiRequest(`/api/goals/${encodeURIComponent(goalId)}/deposit`, {
          method: 'POST',
          body: { amount, walletId, date, note }
        });
        closeModal('goalDepositModal');
        await loadState();
        showToast('تم الإيداع في الهدف وخصم المبلغ من المحفظة', 'success');
      } catch (err) {
        errEl.textContent = err.message;
      } finally {
        submitBtn.disabled = false;
      }
    });

    $('commitmentForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = $('commitmentFormError');
      errEl.textContent = '';

      const id = $('commitmentIdInput').value;
      const name = $('commitmentTitleInput').value.trim();
      const amount = Number($('commitmentAmountInput').value);
      const dueDay = Number($('commitmentDueDayInput').value);
      const kind = $('commitmentKindSelect').value;
      const category = $('commitmentCategorySelect').value;
      const walletId = $('commitmentWalletSelect').value;
      const note = $('commitmentNoteInput').value.trim();

      if (!name) {
        errEl.textContent = 'اسم الالتزام مطلوب';
        return;
      }

      const submitBtn = $('commitmentSubmitBtn');
      submitBtn.disabled = true;
      try {
        await apiRequest(id ? `/api/commitments/${encodeURIComponent(id)}` : '/api/commitments', {
          method: id ? 'PUT' : 'POST',
          body: { name, amount, dueDay, kind, category, walletId, note }
        });
        closeModal('commitmentModal');
        await loadState();
        showToast(id ? 'تم تحديث الالتزام' : 'تمت إضافة الالتزام بنجاح', 'success');
      } catch (err) {
        errEl.textContent = err.message;
      } finally {
        submitBtn.disabled = false;
      }
    });
  }

  function bindDelegatedActions() {
    document.addEventListener('click', async (e) => {
      const target = e.target.closest('button');
      if (!target || !appState.data) return;

      if (target.dataset.viewReceipt) {
        const tx = appState.data.transactions.find((t) => t.id === target.dataset.viewReceipt);
        if (tx && tx.receiptImage && $('receiptModalImg')) {
          $('receiptModalImg').src = tx.receiptImage;
          openModal('receiptPreviewModal');
        }
        return;
      }

      if (target.dataset.editTx) {
        const tx = appState.data.transactions.find((t) => t.id === target.dataset.editTx);
        if (tx) openTxModal({ tx });
        return;
      }

      if (target.dataset.deleteTx) {
        const ok = await askConfirm({
          title: 'حذف المعاملة',
          message: 'هل أنت متأكد من حذف هذه المعاملة نهائياً؟',
          okLabel: 'حذف المعاملة'
        });
        if (!ok) return;
        try {
          await apiRequest(`/api/transactions/${encodeURIComponent(target.dataset.deleteTx)}`, { method: 'DELETE' });
          await loadState();
          showToast('تم حذف المعاملة', 'success');
        } catch (err) {
          showToast(err.message, 'error');
        }
        return;
      }

      if (target.dataset.editWallet) {
        const w = appState.data.wallets.find((x) => x.id === target.dataset.editWallet);
        if (w) openWalletModal(w);
        return;
      }

      if (target.dataset.deleteWallet) {
        const ok = await askConfirm({
          title: 'حذف المحفظة',
          message: 'هل تريد حذف هذه المحفظة؟ (لا يمكن حذف محفظة مرتبطة بمعاملات أو التزامات)',
          okLabel: 'حذف المحفظة'
        });
        if (!ok) return;
        try {
          await apiRequest(`/api/wallets/${encodeURIComponent(target.dataset.deleteWallet)}`, { method: 'DELETE' });
          await loadState();
          showToast('تم حذف المحفظة', 'success');
        } catch (err) {
          showToast(err.message, 'error');
        }
        return;
      }

      if (target.dataset.editBudget) {
        const b = appState.data.budgets.find((x) => x.id === target.dataset.editBudget);
        if (b) openBudgetModal(b);
        return;
      }

      if (target.dataset.deleteBudget) {
        const ok = await askConfirm({
          title: 'حذف الميزانية',
          message: 'هل تريد حذف ميزانية هذه الفئة؟',
          okLabel: 'حذف'
        });
        if (!ok) return;
        try {
          await apiRequest(`/api/budgets/${encodeURIComponent(target.dataset.deleteBudget)}`, { method: 'DELETE' });
          await loadState();
          showToast('تم حذف الميزانية', 'success');
        } catch (err) {
          showToast(err.message, 'error');
        }
        return;
      }

      if (target.dataset.editGoal) {
        const g = appState.data.goals.find((x) => x.id === target.dataset.editGoal);
        if (g) openGoalModal(g);
        return;
      }

      if (target.dataset.deleteGoal) {
        const ok = await askConfirm({
          title: 'حذف الهدف الادخاري',
          message: 'هل أنت متأكد من حذف هذا الهدف؟',
          okLabel: 'حذف الهدف'
        });
        if (!ok) return;
        try {
          await apiRequest(`/api/goals/${encodeURIComponent(target.dataset.deleteGoal)}`, { method: 'DELETE' });
          await loadState();
          showToast('تم حذف الهدف', 'success');
        } catch (err) {
          showToast(err.message, 'error');
        }
        return;
      }

      if (target.dataset.depositGoal) {
        const g = appState.data.goals.find((x) => x.id === target.dataset.depositGoal);
        if (g) openGoalDepositModal(g);
        return;
      }

      if (target.dataset.payCommitment) {
        const id = target.dataset.payCommitment;
        target.disabled = true;
        try {
          await apiRequest(`/api/commitments/${encodeURIComponent(id)}/pay`, {
            method: 'POST',
            body: { month: appState.selectedMonth }
          });
          await loadState();
          showToast('تم سداد الالتزام وتسجيل المصروف بنجاح', 'success');
        } catch (err) {
          showToast(err.message, 'error');
          target.disabled = false;
        }
        return;
      }

      if (target.dataset.editCommitment) {
        const c = appState.data.commitments.find((x) => x.id === target.dataset.editCommitment);
        if (c) openCommitmentModal(c);
        return;
      }

      if (target.dataset.deleteCommitment) {
        const ok = await askConfirm({
          title: 'حذف الالتزام',
          message: 'هل تريد حذف هذا الالتزام الشهري؟',
          okLabel: 'حذف الالتزام'
        });
        if (!ok) return;
        try {
          await apiRequest(`/api/commitments/${encodeURIComponent(target.dataset.deleteCommitment)}`, { method: 'DELETE' });
          await loadState();
          showToast('تم حذف الالتزام', 'success');
        } catch (err) {
          showToast(err.message, 'error');
        }
      }
    });
  }

  function formatSyncTimestamp(isoStr) {
    if (!isoStr) return 'لم تتم بعد';
    try {
      const dt = new Date(isoStr);
      if (Number.isNaN(dt.getTime())) return 'الآن';
      return dt.toLocaleString('ar-EG', {
        hour: '2-digit',
        minute: '2-digit',
        day: 'numeric',
        month: 'short'
      });
    } catch {
      return isoStr;
    }
  }

  function setAuthMode(mode) {
    appState.authMode = mode === 'signup' ? 'signup' : 'signin';
    document.querySelectorAll('.auth-tab-btn[data-auth-mode]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.authMode === appState.authMode);
    });
    const submitBtn = $('authSubmitBtn');
    const pwInput = $('authPasswordInput');
    const userGroup = $('authUsernameGroup');
    const errEl = $('authFormError');
    if (errEl) errEl.textContent = '';
    if (userGroup) userGroup.classList.toggle('hidden', appState.authMode !== 'signup');
    if (submitBtn) {
      submitBtn.textContent = appState.authMode === 'signup'
        ? 'إنشاء حساب سحابي جديد'
        : 'تسجيل الدخول والمزامنة';
    }
    if (pwInput) {
      pwInput.setAttribute('autocomplete', appState.authMode === 'signup' ? 'new-password' : 'current-password');
    }
  }

  function setGateAuthMode(mode) {
    appState.gateAuthMode = mode === 'signup' ? 'signup' : 'signin';
    document.querySelectorAll('.auth-tab-btn[data-gate-mode]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.gateMode === appState.gateAuthMode);
    });
    const submitBtn = $('gateSubmitBtn');
    const pwInput = $('gatePasswordInput');
    const userGroup = $('gateUsernameGroup');
    const errEl = $('gateFormError');
    if (errEl) errEl.textContent = '';
    if (userGroup) userGroup.classList.toggle('hidden', appState.gateAuthMode !== 'signup');
    if (submitBtn) {
      submitBtn.textContent = appState.gateAuthMode === 'signup'
        ? 'إنشاء حسابي والبدء من الصفر'
        : 'تسجيل الدخول لحسابي';
    }
    if (pwInput) {
      pwInput.setAttribute('autocomplete', appState.gateAuthMode === 'signup' ? 'new-password' : 'current-password');
    }
  }

  function updateAuthGateVisibility() {
    const cloud = window.MasroufyCloud;
    const gate = $('authGate');
    const shell = document.querySelector('.app-shell');
    if (!gate || !shell || !cloud) return false;

    const status = cloud.getStatus();
    const shouldShowGate = status.mode === 'standalone' && !status.isAuthenticated && !appState.guestMode;
    gate.classList.toggle('hidden', !shouldShowGate);
    shell.classList.toggle('hidden', shouldShowGate);
    return shouldShowGate;
  }

  function renderCloudStatus() {
    const cloud = window.MasroufyCloud;
    const pillBtn = $('cloudSyncPillBtn');
    const pillLabel = pillBtn ? pillBtn.querySelector('.cloud-pill-label') : null;
    const cloudCard = document.querySelector('.settings-card--cloud');
    const statusTitle = $('cloudStatusTitle');
    const statusDesc = $('cloudStatusDesc');
    const openAuthBtn = $('openAuthModalBtn');
    const syncNowBtn = $('syncNowBtn');
    const pushLocalBtn = $('pushLocalToCloudBtn');
    const signOutBtn = $('signOutCloudBtn');
    const installBtn = $('installPwaBtn');
    const guestPanel = $('authGuestPanel');
    const connectedPanel = $('authConnectedPanel');
    const userEmailEl = $('authUserEmail');
    const lastSyncEl = $('authLastSync');

    if (installBtn) {
      installBtn.classList.toggle('hidden', !appState.deferredInstallPrompt);
    }

    if (!cloud) return;
    const status = cloud.getStatus();

    const stateClasses = ['is-connected', 'is-syncing', 'is-pending'];
    if (pillBtn) pillBtn.classList.remove(...stateClasses);
    if (cloudCard) cloudCard.classList.remove(...stateClasses);

    if (status.isAuthenticated && status.user) {
      const activeCls = status.syncInProgress
        ? 'is-syncing'
        : (status.pendingSync ? 'is-pending' : 'is-connected');
      if (pillBtn) pillBtn.classList.add(activeCls);
      if (cloudCard) cloudCard.classList.add(activeCls);

      const displayName = status.username || status.user.email.split('@')[0] || 'حسابي';
      if (pillLabel) {
        if (status.syncInProgress) pillLabel.textContent = 'جاري المزامنة...';
        else if (status.pendingSync) pillLabel.textContent = 'بانتظار الإنترنت';
        else pillLabel.textContent = displayName;
      }

      const sidebarBadge = $('sidebarStatusBadge');
      const sidebarText = $('sidebarStatusText');
      const sidebarSignOut = $('sidebarSignOutBtn');
      if (sidebarBadge) sidebarBadge.textContent = displayName;
      if (sidebarText) sidebarText.textContent = `${status.user.email} · حساب خاص ومشفر`;
      if (sidebarSignOut) sidebarSignOut.classList.remove('hidden');

      if (statusTitle) {
        statusTitle.textContent = status.pendingSync
          ? `متصل بالسحابة (${status.user.email}) — تغييرات بانتظار الإنترنت`
          : `متصل بالسحابة (${status.user.email})`;
      }
      if (statusDesc) {
        statusDesc.textContent = status.pendingSync
          ? 'تم حفظ تعديلاتك على الجهاز، وهيتم رفعها تلقائياً بمجرد عودة الإنترنت أو بالضغط على مزامنة فورية.'
          : `كل معاملاتك ومحافظك متزامنة بأمان على Supabase Cloud. آخر مزامنة: ${formatSyncTimestamp(status.lastSyncAt)}.`;
      }

      if (openAuthBtn) openAuthBtn.textContent = 'تفاصيل الحساب السحابي';
      if (syncNowBtn) {
        syncNowBtn.classList.remove('hidden');
        syncNowBtn.disabled = status.syncInProgress;
      }
      if (pushLocalBtn) {
        pushLocalBtn.classList.toggle('hidden', !status.localBackendAvailable);
        pushLocalBtn.disabled = status.syncInProgress;
      }
      if (signOutBtn) signOutBtn.classList.remove('hidden');

      if (guestPanel) guestPanel.classList.add('hidden');
      if (connectedPanel) connectedPanel.classList.remove('hidden');
      if (userEmailEl) userEmailEl.textContent = status.user.email || '—';
      if (lastSyncEl) lastSyncEl.textContent = formatSyncTimestamp(status.lastSyncAt);
    } else {
      if (pillLabel) {
        pillLabel.textContent = 'ضيف — سجّل دخولك';
      }
      const sidebarBadge = $('sidebarStatusBadge');
      const sidebarText = $('sidebarStatusText');
      const sidebarSignOut = $('sidebarSignOutBtn');
      if (sidebarBadge) sidebarBadge.textContent = 'حساب ضيف محلي';
      if (sidebarText) sidebarText.textContent = 'بياناتك على هذا المتصفح فقط. سجّل دخولك لحفظها في حسابك الخاص.';
      if (sidebarSignOut) sidebarSignOut.classList.add('hidden');
      if (statusTitle) {
        statusTitle.textContent = status.mode === 'standalone'
          ? 'وضع الجهاز المستقل (بدون إنترنت)'
          : 'وضع الكمبيوتر المحلي';
      }
      if (statusDesc) {
        statusDesc.textContent = status.mode === 'standalone'
          ? 'بياناتك محفوظة محلياً على متصفح جهازك. سجّل الدخول بحساب سحابي عشان تربط الموبايل والكمبيوتر ببعض.'
          : 'بياناتك شغالة حالياً على ملف السيرفر المحلي (data/finance.json). سجّل الدخول لمزامنتها مع الموبايل والسحابة.';
      }
      if (openAuthBtn) openAuthBtn.textContent = 'تسجيل الدخول / إنشاء حساب سحابي';
      if (syncNowBtn) syncNowBtn.classList.add('hidden');
      if (pushLocalBtn) pushLocalBtn.classList.add('hidden');
      if (signOutBtn) signOutBtn.classList.add('hidden');

      if (guestPanel) guestPanel.classList.remove('hidden');
      if (connectedPanel) connectedPanel.classList.add('hidden');
    }
  }

  function openAuthModal() {
    const errEl = $('authFormError');
    if (errEl) errEl.textContent = '';
    renderCloudStatus();
    openModal('authModal');
  }

  async function triggerManualSync({ silent = false } = {}) {
    const cloud = window.MasroufyCloud;
    if (!cloud || !cloud.getStatus().isAuthenticated) return;
    try {
      await cloud.syncNow();
      await loadState(appState.selectedMonth);
      renderCloudStatus();
      if (!silent) showToast('تمت المزامنة السحابية بنجاح', 'success');
    } catch (err) {
      renderCloudStatus();
      if (!silent) showToast(err.message || 'تعذر الاتصال بالسحابة حالياً', 'error');
    }
  }

  async function handleCloudSignOut() {
    const cloud = window.MasroufyCloud;
    if (!cloud) return;
    await cloud.signOut();
    appState.guestMode = false;
    try {
      sessionStorage.removeItem(GUEST_MODE_KEY);
    } catch { /* ignore */ }
    closeModal('authModal');
    renderCloudStatus();
    updateAuthGateVisibility();
    await loadState(appState.selectedMonth);
    showToast('تم تسجيل الخروج بنجاح', 'info');
  }

  function bindCloudAndPwa() {
    const cloud = window.MasroufyCloud;
    if (cloud) {
      cloud.onStatusChange(() => renderCloudStatus());
    }

    const pillBtn = $('cloudSyncPillBtn');
    if (pillBtn) pillBtn.addEventListener('click', openAuthModal);

    const openAuthBtn = $('openAuthModalBtn');
    if (openAuthBtn) openAuthBtn.addEventListener('click', openAuthModal);

    document.querySelectorAll('.auth-tab-btn[data-auth-mode]').forEach((btn) => {
      btn.addEventListener('click', () => setAuthMode(btn.dataset.authMode));
    });

    const authForm = $('authForm');
    if (authForm && cloud) {
      authForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const errEl = $('authFormError');
        const submitBtn = $('authSubmitBtn');
        errEl.textContent = '';

        const email = $('authEmailInput').value.trim();
        const password = $('authPasswordInput').value;

        if (!email || !email.includes('@')) {
          errEl.textContent = 'اكتب بريداً إلكترونياً صحيحاً';
          return;
        }
        if (!password || password.length < 6) {
          errEl.textContent = 'كلمة المرور لازم تكون 6 أحرف على الأقل';
          return;
        }

        submitBtn.disabled = true;
        try {
          if (appState.authMode === 'signup') {
            const username = ($('authUsernameInput') && $('authUsernameInput').value.trim()) || '';
            if (!username) {
              errEl.textContent = 'اكتب اسم المستخدم أولاً';
              submitBtn.disabled = false;
              return;
            }
            const res = await cloud.signUp(email, password, { username });
            if (res.confirmationRequired) {
              setAuthMode('signin');
              showToast('تم إنشاء الحساب! فعّل رابط الإيميل ثم سجّل الدخول هنا', 'info');
              errEl.textContent = `تم إرسال رابط التفعيل إلى ${res.email}. افتح الإيميل واضغط التفعيل — ولو فتح صفحة فيها localhost فالتفعيل تم بالفعل؛ ارجع هنا واضغط تسجيل الدخول.`;
              return;
            }
            $('authPasswordInput').value = '';
            appState.guestMode = false;
            try { sessionStorage.removeItem(GUEST_MODE_KEY); } catch { /* ignore */ }
            closeModal('authModal');
            updateAuthGateVisibility();
            await loadState(appState.selectedMonth);
            showToast('تم إنشاء حسابك السحابي وبدء محفظتك من الصفر!', 'success');
          } else {
            await cloud.signIn(email, password);
            $('authPasswordInput').value = '';
            appState.guestMode = false;
            try { sessionStorage.removeItem(GUEST_MODE_KEY); } catch { /* ignore */ }
            closeModal('authModal');
            updateAuthGateVisibility();
            await loadState(appState.selectedMonth);
            showToast('تم تسجيل الدخول واستعادة محفظتك الخاصة!', 'success');
          }
        } catch (err) {
          errEl.textContent = err.message || 'تعذر إتمام تسجيل الدخول';
        } finally {
          submitBtn.disabled = false;
          renderCloudStatus();
        }
      });
    }

    const syncNowBtn = $('syncNowBtn');
    if (syncNowBtn) syncNowBtn.addEventListener('click', () => triggerManualSync({ silent: false }));

    const modalSyncBtn = $('modalSyncNowBtn');
    if (modalSyncBtn) modalSyncBtn.addEventListener('click', () => triggerManualSync({ silent: false }));

    const pushLocalBtn = $('pushLocalToCloudBtn');
    if (pushLocalBtn && cloud) {
      pushLocalBtn.addEventListener('click', async () => {
        const ok = await askConfirm({
          title: 'رفع بيانات الكمبيوتر للسحابة',
          message: 'سيتم رفع النسخة المحفوظة محلياً على هذا الكمبيوتر إلى حسابك السحابي لتحديث الموبايل وباقي الأجهزة. هل تريد المتابعة؟',
          okLabel: 'رفع للسحابة الآن',
          danger: false
        });
        if (!ok) return;
        try {
          await cloud.pushLocalBackendToCloud();
          await loadState(appState.selectedMonth);
          showToast('تم رفع بيانات الكمبيوتر للسحابة بنجاح!', 'success');
        } catch (err) {
          showToast(err.message || 'تعذر رفع البيانات المحلية', 'error');
        }
      });
    }

    const signOutBtn = $('signOutCloudBtn');
    if (signOutBtn) signOutBtn.addEventListener('click', handleCloudSignOut);

    const sidebarSignOutBtn = $('sidebarSignOutBtn');
    if (sidebarSignOutBtn) sidebarSignOutBtn.addEventListener('click', handleCloudSignOut);

    const modalSignOutBtn = $('modalSignOutBtn');
    if (modalSignOutBtn) modalSignOutBtn.addEventListener('click', handleCloudSignOut);

    // Botanical Overview empty-state quick buttons
    const bannerAddTx = $('bannerAddTxBtn');
    if (bannerAddTx) {
      bannerAddTx.addEventListener('click', () => {
        if ($('quickAddTxBtn')) $('quickAddTxBtn').click();
      });
    }
    const bannerAddWallet = $('bannerAddWalletBtn');
    if (bannerAddWallet) {
      bannerAddWallet.addEventListener('click', () => {
        switchView('wallets');
        const addWalletBtn = $('addWalletBtn');
        if (addWalletBtn) addWalletBtn.click();
      });
    }

    const gateCountryEl = $('gateCountrySelect');
    if (gateCountryEl) {
      gateCountryEl.value = detectDefaultCountryFromTimezone();
    }

    // Auth Gate bindings (for standalone / GitHub Pages / Cloudflare)
    document.querySelectorAll('.auth-tab-btn[data-gate-mode]').forEach((btn) => {
      btn.addEventListener('click', () => setGateAuthMode(btn.dataset.gateMode));
    });

    const gateForm = $('gateAuthForm');
    if (gateForm && cloud) {
      gateForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const errEl = $('gateFormError');
        const submitBtn = $('gateSubmitBtn');
        errEl.textContent = '';

        const email = $('gateEmailInput').value.trim();
        const password = $('gatePasswordInput').value;

        if (!email || !email.includes('@')) {
          errEl.textContent = 'اكتب بريداً إلكترونياً صحيحاً';
          return;
        }
        if (!password || password.length < 6) {
          errEl.textContent = 'كلمة المرور لازم تكون 6 أحرف على الأقل';
          return;
        }

        submitBtn.disabled = true;
        try {
          if (appState.gateAuthMode === 'signup') {
            const username = ($('gateUsernameInput') && $('gateUsernameInput').value.trim()) || '';
            if (!username) {
              errEl.textContent = 'اكتب اسم المستخدم أولاً';
              submitBtn.disabled = false;
              return;
            }
            const res = await cloud.signUp(email, password, { username });
            if (res.confirmationRequired) {
              setGateAuthMode('signin');
              showToast('تم إنشاء الحساب! فعّل رابط الإيميل ثم سجّل الدخول هنا', 'info');
              errEl.textContent = `تم إرسال رابط التفعيل إلى ${res.email}. افتح الإيميل واضغط التفعيل — ولو فتح صفحة فيها localhost فالتفعيل تم بالفعل؛ ارجع هنا واضغط تسجيل الدخول.`;
              return;
            }
            $('gatePasswordInput').value = '';
            const chosenCountry = ($('gateCountrySelect') && $('gateCountrySelect').value) || detectDefaultCountryFromTimezone();
            const chosenCurrency = COUNTRY_TO_CURRENCY[chosenCountry] || 'EGP';
            await apiRequest('/api/settings', { method: 'PATCH', body: { country: chosenCountry, currency: chosenCurrency } });
            updateAuthGateVisibility();
            await loadState(appState.selectedMonth);
            showToast('أهلاً بك! تم إنشاء حسابك الخاص وبدء محفظتك من الصفر.', 'success');
          } else {
            await cloud.signIn(email, password);
            $('gatePasswordInput').value = '';
            updateAuthGateVisibility();
            await loadState(appState.selectedMonth);
            showToast('تم تسجيل الدخول واستعادة محفظتك الخاصة بنجاح!', 'success');
          }
        } catch (err) {
          errEl.textContent = err.message || 'تعذر إتمام تسجيل الدخول';
        } finally {
          submitBtn.disabled = false;
          renderCloudStatus();
        }
      });
    }

    const gateGuestBtn = $('gateGuestBtn');
    if (gateGuestBtn) {
      gateGuestBtn.addEventListener('click', async () => {
        appState.guestMode = true;
        try {
          sessionStorage.setItem(GUEST_MODE_KEY, '1');
        } catch { /* ignore */ }
        const chosenCountry = ($('gateCountrySelect') && $('gateCountrySelect').value) || detectDefaultCountryFromTimezone();
        const chosenCurrency = COUNTRY_TO_CURRENCY[chosenCountry] || 'EGP';
        try {
          await apiRequest('/api/settings', { method: 'PATCH', body: { country: chosenCountry, currency: chosenCurrency } });
        } catch { /* ignore */ }
        updateAuthGateVisibility();
        await loadState(appState.selectedMonth);
        showToast('دخلت كضيف محلي — تقدر تسجل حساب خاص في أي وقت من الزر العلوي', 'info');
      });
    }

    // PWA Install Prompt
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      appState.deferredInstallPrompt = e;
      renderCloudStatus();
    });

    window.addEventListener('appinstalled', () => {
      appState.deferredInstallPrompt = null;
      renderCloudStatus();
      showToast('تم تثبيت تطبيق مصروفي على جهازك بنجاح!', 'success');
    });

    const installBtn = $('installPwaBtn');
    if (installBtn) {
      installBtn.addEventListener('click', async () => {
        const promptEvent = appState.deferredInstallPrompt;
        if (!promptEvent) return;
        promptEvent.prompt();
        await promptEvent.userChoice;
        appState.deferredInstallPrompt = null;
        renderCloudStatus();
      });
    }

    // Auto-sync on reconnect / window focus (throttled to 15s)
    const maybeAutoSync = () => {
      if (!cloud || !cloud.getStatus().isAuthenticated) return;
      const now = Date.now();
      if (now - appState.lastAutoSyncMs < 15000) return;
      appState.lastAutoSyncMs = now;
      triggerManualSync({ silent: true });
    };

    window.addEventListener('online', () => {
      if (cloud && cloud.getStatus().isAuthenticated) {
        appState.lastAutoSyncMs = Date.now();
        triggerManualSync({ silent: false });
      }
    });

    window.addEventListener('focus', maybeAutoSync);

    // Register Service Worker cleanly
    if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js').catch(() => {
          // Service worker optional in restricted preview contexts
        });
      });
    }
  }

  // ==================== Voice Entry, Receipt Compression, Reminder & App Lock ====================
  function normalizeArabicDigits(str) {
    return String(str || '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  }

  function parseArabicVoiceCommand(transcript) {
    const raw = normalizeArabicDigits(transcript).trim();
    const lower = raw.toLowerCase();

    let type = 'expense';
    if (/(قبضت|استلمت|جالي|وصلني|دخل|مرتب|راتب|بونص|مكاف|ارباح|عائد|فريلانس|ربحت|بعت)/.test(lower)) {
      type = 'income';
    } else if (/(حولت|تحويل)/.test(lower)) {
      type = 'transfer';
    }

    const numMatch = raw.match(/(\d+(?:[.,]\d+)?)/);
    const amount = numMatch ? Number(numMatch[1].replace(',', '.')) : null;

    let matchedCategory = null;
    if (type === 'income') {
      if (/(مرتب|راتب)/.test(lower)) matchedCategory = 'salary';
      else if (/(فريلانس|شغل حر|مشروع)/.test(lower)) matchedCategory = 'freelance';
      else if (/(بونص|مكاف)/.test(lower)) matchedCategory = 'bonus';
      else if (/(استثمار|عائد|فائده|فائدة)/.test(lower)) matchedCategory = 'investment';
    } else if (type === 'expense') {
      if (/(اكل|أكل|غداء|عشاء|فطار|مطعم|قهوه|قهوة|كافيه|سندوتش|كشري|شاي|عصير|اكلت)/.test(lower)) matchedCategory = 'food';
      else if (/(سوبر|ماركت|مقاضي|خضار|فاكهه|فاكهة|بقالة|عيش|لبن|جبن)/.test(lower)) matchedCategory = 'groceries';
      else if (/(مواصلات|بنزين|اوبر|أوبر|كريم|مترو|تاكسي|ميكروباص|تذكرة|اتوبيس)/.test(lower)) matchedCategory = 'transport';
      else if (/(فاتور|كهرباء|نت|انترنت|إنترنت|غاز|ميه|مياه|شحن|باقه|باقة|موبايل)/.test(lower)) matchedCategory = 'bills';
      else if (/(ايجار|إيجار|سكن|شقة)/.test(lower)) matchedCategory = 'housing';
      else if (/(دواء|دوا|صيدلية|دكتور|كشف|علاج|مستشفى|صحة|تحاليل)/.test(lower)) matchedCategory = 'health';
      else if (/(لبس|هدوم|شراء|مشتريات|حذاء|بنطلون|تيشيرت|جزمه|جزمة)/.test(lower)) matchedCategory = 'shopping';
      else if (/(خروج|سينما|فسحه|فسحة|ترفيه|نادي)/.test(lower)) matchedCategory = 'entertainment';
      else if (/(كورس|تعليم|كتاب|جامعة|مدرسة|دروس)/.test(lower)) matchedCategory = 'education';
      else if (/(قسط|اقساط|أقساط|التزام)/.test(lower)) matchedCategory = 'installments';
      else if (/(ادخار|تحويش|هدف|حوش)/.test(lower)) matchedCategory = 'savings';
    }

    const customList = (appState.data && appState.data.categories) || [];
    if (!matchedCategory && type !== 'transfer') {
      const matchedCustom = customList.find(
        (c) => c.type === type && c.label && lower.includes(c.label.toLowerCase())
      );
      if (matchedCustom) {
        matchedCategory = matchedCustom.id;
      }
    }

    const cleanSubject = raw
      .replace(/(\d+(?:[.,]\d+)?)/g, '')
      .replace(/(^|\s)(جنيه|جنيهاً|ج\.م|ريال|دولار|درهم|صرفت|دفعت|اشتريت|جبت|قبضت|استلمت|جالي|وصلني|بـ|على|عشان|علشان|في|من|لـ|لأجل|اليوم|النهارده|امبارح)(\s|$)/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    let inferredCategoryLabel = null;
    if (!matchedCategory && type !== 'transfer' && cleanSubject && cleanSubject.length >= 2) {
      inferredCategoryLabel = cleanSubject.split(' ').slice(0, 3).join(' ').slice(0, 32);
    }

    const category = matchedCategory || (type === 'income' ? 'other_income' : (type === 'transfer' ? 'transfer' : 'other_expense'));
    const title = cleanSubject || raw;

    return { type, amount, category, matchedCategory, inferredCategoryLabel, title };
  }

  async function ensureCategoryIdForParsed(parsed) {
    if (parsed.matchedCategory || parsed.type === 'transfer') {
      return { categoryId: parsed.category, createdLabel: null };
    }
    if (!parsed.inferredCategoryLabel) {
      return { categoryId: parsed.category, createdLabel: null };
    }

    const existing = ((appState.data && appState.data.categories) || []).find(
      (c) => c.type === parsed.type && c.label.toLowerCase() === parsed.inferredCategoryLabel.toLowerCase()
    );
    if (existing) {
      return { categoryId: existing.id, createdLabel: null };
    }

    const palette = ['#2D6A4F', '#C68B2C', '#3B7A8C', '#C2593F', '#6B705C', '#52B788'];
    const color = palette[Math.floor(Math.random() * palette.length)];
    const patchRes = await apiRequest('/api/settings', {
      method: 'PATCH',
      body: {
        addCustomCategory: {
          label: parsed.inferredCategoryLabel,
          type: parsed.type,
          color
        }
      }
    });
    const customList = (patchRes && patchRes.settings && patchRes.settings.customCategories) || [];
    const created = customList.find(
      (c) => c.type === parsed.type && c.label.toLowerCase() === parsed.inferredCategoryLabel.toLowerCase()
    );
    if (created) {
      return { categoryId: created.id, createdLabel: created.label };
    }
    return { categoryId: parsed.category, createdLabel: null };
  }

  async function executeAutoVoiceTransaction(sentence) {
    const text = String(sentence || '').trim();
    if (!text) return;
    if (!appState.data || !Array.isArray(appState.data.wallets) || appState.data.wallets.length === 0) {
      showToast('أنشئ محفظة أولاً قبل تسجيل المعاملات', 'error');
      return;
    }

    const parsed = parseArabicVoiceCommand(text);
    if (!parsed.amount || parsed.amount <= 0) {
      openTxModal({ defaultType: parsed.type });
      if (parsed.title) $('txTitleInput').value = parsed.title;
      showToast('اكتب المبلغ فقط ثم اضغط حفظ المعاملة', 'info');
      return;
    }

    try {
      const { categoryId, createdLabel } = await ensureCategoryIdForParsed(parsed);
      const wallets = appState.data.wallets;
      const lower = text.toLowerCase();
      const matchedWallet = wallets.find((w) => w.name && lower.includes(w.name.toLowerCase())) || wallets[0];
      const toWallet = parsed.type === 'transfer'
        ? (wallets.find((w) => w.id !== matchedWallet.id) || wallets[0])
        : null;

      if (parsed.type === 'transfer' && (!toWallet || toWallet.id === matchedWallet.id)) {
        openTxModal({ defaultType: 'transfer' });
        $('txAmountInput').value = String(parsed.amount);
        $('txTitleInput').value = parsed.title;
        return;
      }

      const today = getTodayDate();
      await apiRequest('/api/transactions', {
        method: 'POST',
        body: {
          type: parsed.type,
          amount: parsed.amount,
          category: categoryId,
          walletId: matchedWallet.id,
          toWalletId: toWallet ? toWallet.id : null,
          date: today,
          title: parsed.title,
          note: 'مسجلة تلقائياً بالصوت',
          recurring: false
        }
      });
      await loadState(today.slice(0, 7));

      const catLabel = createdLabel
        || (((appState.data && appState.data.categories) || []).find((c) => c.id === categoryId) || {}).label
        || parsed.title;
      const extraCatNote = createdLabel ? ` (تم إنشاء قسم جديد: "${createdLabel}")` : '';
      showToast(`تم تسجيل ${formatMoney(parsed.amount)} في قسم "${catLabel}" بنجاح!${extraCatNote}`, 'success');
      checkDailyReminder();
    } catch (err) {
      showToast(err.message || 'تعذر تسجيل المعاملة تلقائياً', 'error');
    }
  }

  function compressReceiptFile(file) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type || !file.type.startsWith('image/')) {
        reject(new Error('اختر ملف صورة صالح للفاتورة'));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('تعذر قراءة صورة الفاتورة'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('تعذر معالجة صورة الفاتورة'));
        img.onload = () => {
          const maxWidth = 900;
          const scale = img.width > maxWidth ? maxWidth / img.width : 1;
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.68);
          if (dataUrl.length > 360000) {
            resolve(canvas.toDataURL('image/jpeg', 0.48));
          } else {
            resolve(dataUrl);
          }
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function bindVoiceReceiptAndCurrency() {
    const curSel = $('txCurrencySelect');
    const rateInput = $('txExchangeRateInput');
    const amtInput = $('txAmountInput');
    if (curSel) {
      curSel.addEventListener('change', () => {
        if (rateInput) rateInput.value = '';
        updateTxCurrencyPreview();
      });
    }
    if (rateInput) rateInput.addEventListener('input', updateTxCurrencyPreview);
    if (amtInput) amtInput.addEventListener('input', updateTxCurrencyPreview);

    const receiptInput = $('txReceiptInput');
    if (receiptInput) {
      receiptInput.addEventListener('change', async (e) => {
        const file = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!file) return;
        try {
          const dataUrl = await compressReceiptFile(file);
          setTxReceiptPreview(dataUrl);
          showToast('تم إرفاق وضغط صورة الفاتورة بنجاح', 'success');
        } catch (err) {
          showToast(err.message || 'تعذر إرفاق الصورة', 'error');
        }
      });
    }
    const removeReceiptBtn = $('txReceiptRemoveBtn');
    if (removeReceiptBtn) {
      removeReceiptBtn.addEventListener('click', () => setTxReceiptPreview(null));
    }

    const voiceBtn = $('txVoiceBtn');
    const voiceStatus = $('txVoiceStatus');
    if (voiceBtn) {
      const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SpeechRec) {
        voiceBtn.addEventListener('click', () => {
          showToast('الإدخال الصوتي غير مدعوم في هذا المتصفح (جرّب Chrome أو Edge)', 'info');
        });
      } else {
        voiceBtn.addEventListener('click', () => {
          const rec = new SpeechRec();
          rec.lang = 'ar-EG';
          rec.interimResults = false;
          rec.maxAlternatives = 1;
          voiceBtn.classList.add('is-listening');
          if (voiceStatus) voiceStatus.textContent = 'تحدث الآن... (مثال: صرفت 150 جنيه أكل)';

          rec.onresult = async (event) => {
            const transcript = event.results && event.results[0] && event.results[0][0]
              ? event.results[0][0].transcript
              : '';
            if (!transcript) return;
            const parsed = parseArabicVoiceCommand(transcript);
            const { categoryId } = await ensureCategoryIdForParsed(parsed);
            await loadState(appState.selectedMonth);
            setTxModalType(parsed.type);
            if (parsed.type !== 'transfer') {
              populateTxCategoryOptions(parsed.type, categoryId);
            }
            if (parsed.amount && parsed.amount > 0) {
              $('txAmountInput').value = String(parsed.amount);
              updateTxCurrencyPreview();
            }
            if (parsed.title) {
              $('txTitleInput').value = parsed.title;
            }
            if (voiceStatus) voiceStatus.textContent = `سمعت: "${transcript}"`;
            showToast('تم تعبئة المعاملة من صوتك — راجعها واضغط حفظ', 'success');
          };
          rec.onerror = () => {
            if (voiceStatus) voiceStatus.textContent = 'تعذر سماع الصوت، حاول مرة أخرى';
          };
          rec.onend = () => {
            voiceBtn.classList.remove('is-listening');
          };
          try {
            rec.start();
          } catch {
            voiceBtn.classList.remove('is-listening');
          }
        });
      }
    }

    // Hero Elderly-Friendly Quick Actions & One-Tap Auto Voice
    if ($('heroExpenseBtn')) {
      $('heroExpenseBtn').addEventListener('click', () => openTxModal({ defaultType: 'expense' }));
    }
    if ($('heroIncomeBtn')) {
      $('heroIncomeBtn').addEventListener('click', () => openTxModal({ defaultType: 'income' }));
    }
    const sentenceForm = $('heroQuickSentenceForm');
    if (sentenceForm) {
      sentenceForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const inputEl = $('heroQuickSentenceInput');
        const text = inputEl ? inputEl.value.trim() : '';
        if (!text) return;
        await executeAutoVoiceTransaction(text);
        inputEl.value = '';
      });
    }

    const heroVoiceBtn = $('heroVoiceBtn');
    const heroVoiceHint = $('heroVoiceHint');
    if (heroVoiceBtn) {
      const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SpeechRec) {
        heroVoiceBtn.addEventListener('click', () => {
          if ($('heroQuickSentenceInput')) $('heroQuickSentenceInput').focus();
          showToast('اكتب الجملة في الخانة بالأسفل وسنسجلها فوراً، أو استخدم متصفح Chrome/Edge للصوت', 'info');
        });
      } else {
        heroVoiceBtn.addEventListener('click', () => {
          const rec = new SpeechRec();
          rec.lang = 'ar-EG';
          rec.interimResults = false;
          rec.maxAlternatives = 1;
          heroVoiceBtn.classList.add('is-listening');
          if (heroVoiceHint) heroVoiceHint.textContent = 'تحدث الآن... مثلاً: "دفعت 100 جنيه صيانة"';

          rec.onresult = async (event) => {
            const transcript = event.results && event.results[0] && event.results[0][0]
              ? event.results[0][0].transcript
              : '';
            if (transcript) {
              if ($('heroQuickSentenceInput')) $('heroQuickSentenceInput').value = transcript;
              await executeAutoVoiceTransaction(transcript);
            }
          };
          rec.onerror = () => {
            showToast('تعذر سماع الصوت — تأكد من إذن الميكروفون أو اكتب الجملة بالأسفل', 'info');
          };
          rec.onend = () => {
            heroVoiceBtn.classList.remove('is-listening');
            if (heroVoiceHint) heroVoiceHint.textContent = 'سجّل بالصوت';
          };
          try {
            rec.start();
          } catch {
            heroVoiceBtn.classList.remove('is-listening');
          }
        });
      }
    }

    // Manual Custom Category inside txModal
    if ($('txNewCatToggleBtn') && $('txNewCatRow')) {
      $('txNewCatToggleBtn').addEventListener('click', () => {
        $('txNewCatRow').classList.toggle('hidden');
        if (!$('txNewCatRow').classList.contains('hidden') && $('txNewCatInput')) {
          $('txNewCatInput').focus();
        }
      });
    }
    if ($('txNewCatSaveBtn')) {
      $('txNewCatSaveBtn').addEventListener('click', async () => {
        const label = ($('txNewCatInput').value || '').trim();
        const type = $('txTypeInput').value === 'income' ? 'income' : 'expense';
        if (!label) {
          showToast('اكتب اسم الفئة الجديدة أولاً', 'error');
          return;
        }
        try {
          await apiRequest('/api/settings', {
            method: 'PATCH',
            body: { addCustomCategory: { label, type, color: '#2D6A4F' } }
          });
          await loadState(appState.selectedMonth);
          const created = ((appState.data && appState.data.categories) || []).find(
            (c) => c.type === type && c.label.toLowerCase() === label.toLowerCase()
          );
          populateTxCategoryOptions(type, created ? created.id : '');
          $('txNewCatInput').value = '';
          $('txNewCatRow').classList.add('hidden');
          showToast(`تمت إضافة الفئة "${label}" بنجاح`, 'success');
        } catch (err) {
          showToast(err.message || 'تعذر إضافة الفئة', 'error');
        }
      });
    }
  }

  function getReminderConfig() {
    try {
      const raw = localStorage.getItem(REMINDER_STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch { /* ignore */ }
    return { enabled: false, time: '21:00', lastNotifiedDate: '' };
  }

  function saveReminderConfig(cfg) {
    try {
      localStorage.setItem(REMINDER_STORAGE_KEY, JSON.stringify(cfg));
    } catch { /* ignore */ }
  }

  function renderReminderSettings() {
    const cfg = getReminderConfig();
    if ($('reminderEnabledInput')) $('reminderEnabledInput').checked = Boolean(cfg.enabled);
    if ($('reminderTimeInput')) $('reminderTimeInput').value = cfg.time || '21:00';
    const hint = $('reminderPermHint');
    if (hint) {
      if (!('Notification' in window)) {
        hint.textContent = 'سيظهر التذكير داخل التطبيق تلقائياً عند فتحه بعد الموعد المحدد.';
      } else if (Notification.permission === 'granted') {
        hint.textContent = 'إشعارات المتصفح مفعّلة بنجاح.';
      } else if (Notification.permission === 'denied') {
        hint.textContent = 'إشعارات المتصفح محجوبة — سيظهر التذكير داخل التطبيق تلقائياً.';
      } else {
        hint.textContent = 'يمكنك تفعيل إشعارات المتصفح أو الاكتفاء بالتنبيه داخل التطبيق.';
      }
    }
  }

  function checkDailyReminder() {
    const cfg = getReminderConfig();
    const banner = $('dailyReminderBanner');
    if (!cfg.enabled || !appState.data) {
      if (banner) banner.classList.add('hidden');
      return;
    }
    const today = getTodayDate();
    const hasTxToday = (appState.data.transactions || []).some((tx) => tx.date === today);
    if (hasTxToday) {
      if (banner) banner.classList.add('hidden');
      return;
    }

    const now = new Date();
    const [hh, mm] = String(cfg.time || '21:00').split(':').map(Number);
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const targetMin = (Number.isFinite(hh) ? hh : 21) * 60 + (Number.isFinite(mm) ? mm : 0);

    if (nowMin >= targetMin) {
      if (banner && appState.reminderDismissedDate !== today) {
        banner.classList.remove('hidden');
      }
      if (cfg.lastNotifiedDate !== today && 'Notification' in window && Notification.permission === 'granted') {
        try {
          new Notification('تذكير مصروفي اليومي', {
            body: 'لم تسجّل مصاريف اليوم بعد — سجلها الآن في ثوانٍ.',
            icon: 'icons/icon-192.png'
          });
          cfg.lastNotifiedDate = today;
          saveReminderConfig(cfg);
        } catch { /* ignore */ }
      }
    }
  }

  function bindReminderControls() {
    const saveBtn = $('reminderSaveBtn');
    const toggle = $('reminderEnabledInput');
    const timeEl = $('reminderTimeInput');
    const permBtn = $('reminderPermBtn');

    const persistReminder = () => {
      const cfg = getReminderConfig();
      cfg.enabled = Boolean(toggle && toggle.checked);
      cfg.time = (timeEl && timeEl.value) || '21:00';
      saveReminderConfig(cfg);
      checkDailyReminder();
    };

    if (toggle) toggle.addEventListener('change', persistReminder);
    if (saveBtn) {
      saveBtn.addEventListener('click', () => {
        persistReminder();
        showToast('تم حفظ موعد التذكير اليومي', 'success');
      });
    }
    if (permBtn && 'Notification' in window) {
      permBtn.addEventListener('click', async () => {
        const perm = await Notification.requestPermission();
        renderReminderSettings();
        showToast(perm === 'granted' ? 'تم تفعيل إشعارات المتصفح' : 'سيعمل التذكير داخل التطبيق', 'info');
      });
    } else if (permBtn) {
      permBtn.classList.add('hidden');
    }

    if ($('reminderBannerLogBtn')) {
      $('reminderBannerLogBtn').addEventListener('click', () => openTxModal());
    }
    if ($('reminderBannerDismissBtn')) {
      $('reminderBannerDismissBtn').addEventListener('click', () => {
        appState.reminderDismissedDate = getTodayDate();
        if ($('dailyReminderBanner')) $('dailyReminderBanner').classList.add('hidden');
      });
    }
    setInterval(checkDailyReminder, 60000);
  }

  async function hashPin(pin) {
    const data = new TextEncoder().encode(`masroufy-pin-v1:${pin}`);
    if (window.crypto && window.crypto.subtle) {
      const buf = await window.crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    return btoa(String(pin));
  }

  function getAppLockKey() {
    const cloud = window.MasroufyCloud;
    const status = cloud ? cloud.getStatus() : null;
    const scope = status && status.isAuthenticated && status.user ? status.user.id : 'guest';
    return `${APPLOCK_STORAGE_PREFIX}${scope}`;
  }

  function getAppLockConfig() {
    try {
      const raw = localStorage.getItem(getAppLockKey());
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function saveAppLockConfig(cfg) {
    try {
      if (cfg) localStorage.setItem(getAppLockKey(), JSON.stringify(cfg));
      else localStorage.removeItem(getAppLockKey());
    } catch { /* ignore */ }
  }

  async function renderAppLockSettings() {
    const cfg = getAppLockConfig();
    const statusEl = $('appLockStatusText');
    const disableBtn = $('disablePinBtn');
    const bioBtn = $('biometricEnableBtn');
    const lockTopBtn = $('appLockBtn');

    if (lockTopBtn) lockTopBtn.classList.toggle('hidden', !cfg || !cfg.pinHash);
    if (disableBtn) disableBtn.classList.toggle('hidden', !cfg || !cfg.pinHash);
    if (statusEl) {
      statusEl.textContent = cfg && cfg.pinHash
        ? (cfg.biometricId ? 'القفل مفعّل (رمز سري PIN + بصمة الجهاز)' : 'القفل مفعّل برمز سري PIN')
        : 'القفل غير مفعل حالياً';
    }

    if (bioBtn && cfg && cfg.pinHash && window.PublicKeyCredential &&
        typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
      try {
        const avail = await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
        bioBtn.classList.toggle('hidden', !avail);
        bioBtn.textContent = cfg.biometricId ? 'البصمة مفعلة ✓' : 'تفعيل البصمة / قفل الجهاز';
      } catch {
        bioBtn.classList.add('hidden');
      }
    } else if (bioBtn) {
      bioBtn.classList.add('hidden');
    }
  }

  function evaluateAppLock() {
    const cfg = getAppLockConfig();
    const overlay = $('appLockOverlay');
    const bioBtn = $('lockBiometricBtn');
    const lockTopBtn = $('appLockBtn');
    if (lockTopBtn) lockTopBtn.classList.toggle('hidden', !cfg || !cfg.pinHash);

    if (!overlay) return false;
    if (cfg && cfg.pinHash && !appState.isUnlocked) {
      overlay.classList.remove('hidden');
      if (bioBtn) bioBtn.classList.toggle('hidden', !cfg.biometricId || !window.PublicKeyCredential);
      return true;
    }
    overlay.classList.add('hidden');
    return false;
  }

  function bindAppLockControls() {
    const savePinBtn = $('savePinBtn');
    const disablePinBtn = $('disablePinBtn');
    const bioEnableBtn = $('biometricEnableBtn');
    const appLockBtn = $('appLockBtn');
    const lockForm = $('appLockForm');
    const lockBioBtn = $('lockBiometricBtn');
    const lockSignOutBtn = $('lockSignOutBtn');

    if (savePinBtn) {
      savePinBtn.addEventListener('click', async () => {
        const pin = ($('pinSetupInput').value || '').trim();
        if (!/^\d{4,6}$/.test(pin)) {
          showToast('أدخل رمزاً مكوناً من 4 إلى 6 أرقام فقط', 'error');
          return;
        }
        const pinHash = await hashPin(pin);
        const prev = getAppLockConfig() || {};
        saveAppLockConfig({ ...prev, pinHash });
        $('pinSetupInput').value = '';
        appState.isUnlocked = true;
        await renderAppLockSettings();
        showToast('تم تفعيل رمز حماية التطبيق بنجاح', 'success');
      });
    }

    if (disablePinBtn) {
      disablePinBtn.addEventListener('click', async () => {
        saveAppLockConfig(null);
        await renderAppLockSettings();
        showToast('تم إلغاء قفل التطبيق', 'info');
      });
    }

    if (bioEnableBtn) {
      bioEnableBtn.addEventListener('click', async () => {
        const cfg = getAppLockConfig();
        if (!cfg || !cfg.pinHash) return;
        try {
          const challenge = new Uint8Array(16);
          window.crypto.getRandomValues(challenge);
          const userId = new Uint8Array(16);
          window.crypto.getRandomValues(userId);
          const cred = await navigator.credentials.create({
            publicKey: {
              challenge,
              rp: { name: 'مصروفي' },
              user: { id: userId, name: 'masroufy-user', displayName: 'مستخدم مصروفي' },
              pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
              authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
              timeout: 60000
            }
          });
          if (cred && cred.rawId) {
            const credId = btoa(String.fromCharCode(...new Uint8Array(cred.rawId)));
            saveAppLockConfig({ ...cfg, biometricId: credId });
            await renderAppLockSettings();
            showToast('تم تفعيل الفتح بالبصمة / قفل الجهاز بنجاح', 'success');
          }
        } catch {
          showToast('تعذر تفعيل البصمة على هذا الجهاز — سيستمر القفل بالرمز السري PIN', 'info');
        }
      });
    }

    if (appLockBtn) {
      appLockBtn.addEventListener('click', () => {
        appState.isUnlocked = false;
        if ($('lockPinInput')) $('lockPinInput').value = '';
        if ($('lockError')) $('lockError').textContent = '';
        evaluateAppLock();
      });
    }

    if (lockForm) {
      lockForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const cfg = getAppLockConfig();
        if (!cfg || !cfg.pinHash) {
          appState.isUnlocked = true;
          evaluateAppLock();
          return;
        }
        const pin = ($('lockPinInput').value || '').trim();
        const hashed = await hashPin(pin);
        if (hashed === cfg.pinHash) {
          appState.isUnlocked = true;
          $('lockPinInput').value = '';
          $('lockError').textContent = '';
          evaluateAppLock();
        } else {
          $('lockError').textContent = 'رمز الحماية غير صحيح';
        }
      });
    }

    if (lockBioBtn) {
      lockBioBtn.addEventListener('click', async () => {
        const cfg = getAppLockConfig();
        if (!cfg || !cfg.biometricId || !navigator.credentials) return;
        try {
          const challenge = new Uint8Array(16);
          window.crypto.getRandomValues(challenge);
          const rawId = Uint8Array.from(atob(cfg.biometricId), (c) => c.charCodeAt(0));
          await navigator.credentials.get({
            publicKey: {
              challenge,
              allowCredentials: [{ type: 'public-key', id: rawId }],
              userVerification: 'required',
              timeout: 60000
            }
          });
          appState.isUnlocked = true;
          $('lockError').textContent = '';
          evaluateAppLock();
        } catch {
          $('lockError').textContent = 'لم تكتمل المصادقة الحيوية — أدخل الرمز السري PIN';
        }
      });
    }

    if (lockSignOutBtn) {
      lockSignOutBtn.addEventListener('click', async () => {
        appState.isUnlocked = true;
        evaluateAppLock();
        await handleCloudSignOut();
      });
    }
  }

  async function init() {
    bindNavigationAndShell();
    bindFiltersAndSettings();
    bindForms();
    bindDelegatedActions();
    bindCloudAndPwa();
    bindVoiceReceiptAndCurrency();
    bindReminderControls();
    bindAppLockControls();

    try {
      if (window.MasroufyCloud) {
        await window.MasroufyCloud.init();
        renderCloudStatus();
        const isGated = updateAuthGateVisibility();
        if (isGated) return;
      }
      evaluateAppLock();
      await loadState();
      checkDailyReminder();
    } catch (err) {
      showToast(err.message || 'تعذر تحميل البيانات من السيرفر', 'error');
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
