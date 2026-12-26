'use strict';

const { ALL_CATEGORIES, getCategoryById } = require('./categories');
const { getCurrentMonth, getDaysInMonth, shiftMonth } = require('./seed');

const ARABIC_MONTHS = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'
];

function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function round1(n) {
  return Math.round((n + Number.EPSILON) * 10) / 10;
}

function formatMonthLabel(ym) {
  const [yStr, mStr] = ym.split('-');
  const mIndex = Number(mStr) - 1;
  return `${ARABIC_MONTHS[mIndex] || mStr} ${yStr}`;
}

function formatShortMonthLabel(ym) {
  const [, mStr] = ym.split('-');
  const mIndex = Number(mStr) - 1;
  return ARABIC_MONTHS[mIndex] || mStr;
}

function computeWalletBalances(wallets, transactions) {
  const statsMap = new Map();
  for (const w of wallets) {
    statsMap.set(w.id, {
      balance: w.initialBalance || 0,
      transactionCount: 0
    });
  }

  for (const tx of transactions) {
    const src = statsMap.get(tx.walletId);
    if (src) {
      src.transactionCount += 1;
      if (tx.type === 'income') {
        src.balance += tx.amount;
      } else if (tx.type === 'expense') {
        src.balance -= tx.amount;
      } else if (tx.type === 'transfer') {
        src.balance -= tx.amount;
      }
    }
    if (tx.type === 'transfer' && tx.toWalletId) {
      const dest = statsMap.get(tx.toWalletId);
      if (dest) {
        dest.transactionCount += 1;
        dest.balance += tx.amount;
      }
    }
  }

  return wallets.map((w) => {
    const stat = statsMap.get(w.id) || { balance: w.initialBalance || 0, transactionCount: 0 };
    return {
      ...w,
      balance: round2(stat.balance),
      transactionCount: stat.transactionCount
    };
  });
}

function percentDelta(current, previous) {
  if (previous === 0) {
    return current === 0 ? 0 : null;
  }
  return round1(((current - previous) / previous) * 100);
}

const INSIGHT_CURRENCY_SYMBOLS = {
  EGP: 'ج.م', SAR: 'ر.س', AED: 'د.إ', KWD: 'د.ك', QAR: 'ر.ق',
  BHD: 'د.ب', OMR: 'ر.ع', JOD: 'د.أ', MAD: 'د.م', USD: '$', EUR: '€', GBP: '£'
};

function buildInsights({
  month,
  monthIncome,
  monthExpense,
  savingsRate,
  categoryBreakdown,
  budgets,
  commitments,
  momComparison,
  currencyLabel = 'ج.م'
}) {
  const insights = [];

  if (monthIncome === 0 && monthExpense === 0) {
    insights.push({
      id: 'empty_month',
      tone: 'info',
      title: 'بداية جديدة للشهر',
      text: `لسه مفيش عمليات مسجلة في ${formatMonthLabel(month)} — سجل أول مصروف أو دخل عشان تبدأ التحليلات تشتغل.`
    });
    return insights;
  }

  const exceeded = budgets.filter((b) => b.status === 'exceeded');
  const warning = budgets.filter((b) => b.status === 'warning');

  if (exceeded.length > 0) {
    const topExceeded = exceeded[0];
    insights.push({
      id: 'budget_exceeded',
      tone: 'danger',
      title: `تجاوزت ميزانية ${topExceeded.label}`,
      text: `صرفت ${topExceeded.spent.toLocaleString('en-US')} ${currencyLabel} من حد ${topExceeded.limit.toLocaleString('en-US')} ${currencyLabel} (${topExceeded.percent}%). حاول تهدي الصرف في البند ده باقي الشهر.`
    });
  } else if (warning.length > 0) {
    const topWarn = warning[0];
    insights.push({
      id: 'budget_warning',
      tone: 'warning',
      title: `قربت من حد ${topWarn.label}`,
      text: `استهلكت ${topWarn.percent}% من ميزانية ${topWarn.label}، فاضلك ${Math.max(0, topWarn.remaining).toLocaleString('en-US')} ${currencyLabel} لحد آخر الشهر.`
    });
  }

  if (categoryBreakdown.length > 0) {
    const topCat = categoryBreakdown[0];
    insights.push({
      id: 'top_category',
      tone: 'info',
      title: `أعلى بند صرف: ${topCat.label}`,
      text: `بند "${topCat.label}" واخد ${topCat.percent}% من إجمالي مصاريف الشهر (${topCat.amount.toLocaleString('en-US')} ${currencyLabel}).`
    });
  }

  const unpaidCommitments = commitments.filter((c) => !c.isPaidThisMonth);
  if (unpaidCommitments.length > 0) {
    const unpaidTotal = round2(unpaidCommitments.reduce((acc, c) => acc + c.amount, 0));
    insights.push({
      id: 'unpaid_commitments',
      tone: 'warning',
      title: `${unpaidCommitments.length} التزامات لسه متسدّدتش`,
      text: `عندك التزامات ثابتة بقيمة ${unpaidTotal.toLocaleString('en-US')} ${currencyLabel} للشهر ده — اعمل حسابها في سيولة المحافظ.`
    });
  }

  if (monthIncome > 0) {
    if (savingsRate >= 20) {
      insights.push({
        id: 'savings_strong',
        tone: 'success',
        title: `معدل ادخار ممتاز (${savingsRate}%)`,
        text: `عاش! وفرت ${(monthIncome - monthExpense).toLocaleString('en-US')} ${currencyLabel} من دخلك الشهر ده — تقدر تحوّل جزء منها لأهدافك الادخارية.`
      });
    } else if (savingsRate < 0) {
      insights.push({
        id: 'deficit_alert',
        tone: 'danger',
        title: 'المصاريف أعلى من الدخل',
        text: `مصاريف الشهر ده زادت عن الدخل بمقدار ${Math.abs(monthIncome - monthExpense).toLocaleString('en-US')} ${currencyLabel}.`
      });
    }
  }

  if (momComparison.expenseChangePercent !== null && momComparison.prevExpense > 0) {
    const diff = momComparison.expenseChangePercent;
    if (diff <= -10) {
      insights.push({
        id: 'mom_drop',
        tone: 'success',
        title: 'مصاريفك أقل من الشهر اللي فات',
        text: `قدرت تقلل مصاريفك بنسبة ${Math.abs(diff)}% مقارنة بشهر ${formatShortMonthLabel(momComparison.prevMonth)}.`
      });
    } else if (diff >= 15) {
      insights.push({
        id: 'mom_spike',
        tone: 'warning',
        title: 'زيادة ملحوظة في المصاريف',
        text: `مصاريف الشهر ده أعلى بنسبة ${diff}% عن شهر ${formatShortMonthLabel(momComparison.prevMonth)}.`
      });
    }
  }

  return insights.slice(0, 4);
}

function buildAnalyticsState(rawState, requestedMonth, referenceDate = new Date()) {
  const currentYm = getCurrentMonth(referenceDate);
  const month = requestedMonth || currentYm;
  const customCategories = Array.isArray(rawState.settings && rawState.settings.customCategories)
    ? rawState.settings.customCategories
    : [];
  const allCategories = [...ALL_CATEGORIES, ...customCategories];
  const customCatMap = new Map(customCategories.map((c) => [c.id, c]));
  const resolveCat = (id) => getCategoryById(id) || customCatMap.get(id) || { label: id, color: '#94A3B8' };

  const wallets = computeWalletBalances(rawState.wallets, rawState.transactions);
  const walletNameMap = new Map(wallets.map((w) => [w.id, w.name]));
  const totalBalance = round2(wallets.reduce((sum, w) => sum + w.balance, 0));

  const [yearNum, monthNum] = month.split('-').map(Number);
  const daysInMonth = getDaysInMonth(yearNum, monthNum);

  let elapsedDaysInMonth = daysInMonth;
  let remainingDaysInMonth = 0;
  if (month === currentYm) {
    elapsedDaysInMonth = Math.max(1, referenceDate.getDate());
    remainingDaysInMonth = Math.max(1, daysInMonth - referenceDate.getDate() + 1);
  } else if (month > currentYm) {
    elapsedDaysInMonth = 0;
    remainingDaysInMonth = daysInMonth;
  }

  let monthIncome = 0;
  let monthExpense = 0;
  const catTotals = new Map();
  const monthlyAgg = new Map();
  const monthSet = new Set([currentYm, month]);

  for (let i = 0; i < 6; i += 1) {
    monthSet.add(shiftMonth(month, -i));
  }

  for (const tx of rawState.transactions) {
    const txMonth = tx.date.slice(0, 7);
    monthSet.add(txMonth);

    if (!monthlyAgg.has(txMonth)) {
      monthlyAgg.set(txMonth, { income: 0, expense: 0 });
    }
    const bucket = monthlyAgg.get(txMonth);
    if (tx.type === 'income') bucket.income += tx.amount;
    if (tx.type === 'expense') bucket.expense += tx.amount;

    if (txMonth === month) {
      if (tx.type === 'income') {
        monthIncome += tx.amount;
      } else if (tx.type === 'expense') {
        monthExpense += tx.amount;
        const entry = catTotals.get(tx.category) || { amount: 0, count: 0 };
        entry.amount += tx.amount;
        entry.count += 1;
        catTotals.set(tx.category, entry);
      }
    }
  }

  monthIncome = round2(monthIncome);
  monthExpense = round2(monthExpense);
  const monthNet = round2(monthIncome - monthExpense);
  const savingsRate = monthIncome > 0
    ? round1(((monthIncome - monthExpense) / monthIncome) * 100)
    : 0;

  const dailyBurnRate = elapsedDaysInMonth > 0
    ? round2(monthExpense / elapsedDaysInMonth)
    : 0;

  const activeBudgetByCategory = new Map();
  for (const b of rawState.budgets) {
    if (!b.month) {
      activeBudgetByCategory.set(b.category, b);
    }
  }
  for (const b of rawState.budgets) {
    if (b.month === month) {
      activeBudgetByCategory.set(b.category, b);
    }
  }
  const activeRawBudgets = Array.from(activeBudgetByCategory.values());

  const budgetsSum = activeRawBudgets.reduce((sum, b) => sum + b.limit, 0);
  const customMonthCap = rawState.settings && rawState.settings.monthlyCaps && rawState.settings.monthlyCaps[month] > 0
    ? rawState.settings.monthlyCaps[month]
    : 0;
  const effectiveMonthlyCap = customMonthCap > 0
    ? round2(customMonthCap)
    : (rawState.settings.monthlyBudgetCap > 0
      ? round2(rawState.settings.monthlyBudgetCap)
      : round2(budgetsSum));

  const safeToSpendDaily = effectiveMonthlyCap > 0 && remainingDaysInMonth > 0
    ? Math.max(0, round2((effectiveMonthlyCap - monthExpense) / remainingDaysInMonth))
    : 0;

  const categoryBreakdown = Array.from(catTotals.entries())
    .map(([catId, info]) => {
      const cat = resolveCat(catId);
      const amount = round2(info.amount);
      return {
        category: catId,
        label: cat.label,
        color: cat.color,
        amount,
        count: info.count,
        percent: monthExpense > 0 ? round1((amount / monthExpense) * 100) : 0
      };
    })
    .sort((a, b) => b.amount - a.amount);

  const sixMonthSeries = [];
  for (let i = 5; i >= 0; i -= 1) {
    const m = shiftMonth(month, -i);
    const agg = monthlyAgg.get(m) || { income: 0, expense: 0 };
    const inc = round2(agg.income);
    const exp = round2(agg.expense);
    sixMonthSeries.push({
      month: m,
      label: formatShortMonthLabel(m),
      fullLabel: formatMonthLabel(m),
      income: inc,
      expense: exp,
      net: round2(inc - exp)
    });
  }

  const prevMonth = shiftMonth(month, -1);
  const prevAgg = monthlyAgg.get(prevMonth) || { income: 0, expense: 0 };
  const prevIncome = round2(prevAgg.income);
  const prevExpense = round2(prevAgg.expense);
  const momComparison = {
    prevMonth,
    prevMonthLabel: formatMonthLabel(prevMonth),
    prevIncome,
    prevExpense,
    prevNet: round2(prevIncome - prevExpense),
    incomeChangePercent: percentDelta(monthIncome, prevIncome),
    expenseChangePercent: percentDelta(monthExpense, prevExpense)
  };

  const budgets = activeRawBudgets.map((b) => {
    const cat = resolveCat(b.category);
    const spentEntry = catTotals.get(b.category);
    const spent = spentEntry ? round2(spentEntry.amount) : 0;
    const remaining = round2(b.limit - spent);
    const percent = b.limit > 0 ? round1((spent / b.limit) * 100) : 0;
    let status = 'ok';
    if (percent >= 100) status = 'exceeded';
    else if (percent >= 80) status = 'warning';

    return {
      ...b,
      label: cat.label,
      color: cat.color,
      spent,
      remaining,
      percent,
      status
    };
  });

  const goals = rawState.goals.map((g) => {
    const remaining = Math.max(0, round2(g.targetAmount - g.savedAmount));
    const percent = g.targetAmount > 0
      ? Math.min(100, round1((g.savedAmount / g.targetAmount) * 100))
      : 0;
    return {
      ...g,
      remaining,
      percent,
      completed: g.savedAmount >= g.targetAmount
    };
  });

  const commitments = rawState.commitments.map((c) => {
    const cat = getCategoryById(c.category) || { label: c.category, color: '#94A3B8' };
    return {
      ...c,
      categoryLabel: cat.label,
      categoryColor: cat.color,
      walletName: walletNameMap.get(c.walletId) || 'محفظة محذوفة',
      isPaidThisMonth: c.lastPaidMonth === month
    };
  });

  const transactions = rawState.transactions
    .map((tx) => {
      const cat = resolveCat(tx.category);
      return {
        ...tx,
        categoryLabel: cat.label,
        categoryColor: cat.color,
        walletName: walletNameMap.get(tx.walletId) || 'محفظة',
        toWalletName: tx.toWalletId ? (walletNameMap.get(tx.toWalletId) || 'محفظة') : null
      };
    })
    .sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });

  const curCode = (rawState.settings && rawState.settings.currency) || 'EGP';
  const currencyLabel = INSIGHT_CURRENCY_SYMBOLS[curCode] || curCode;

  const insights = buildInsights({
    month,
    monthIncome,
    monthExpense,
    savingsRate,
    categoryBreakdown,
    budgets,
    commitments,
    momComparison,
    currencyLabel
  });

  const availableMonths = Array.from(monthSet).sort((a, b) => b.localeCompare(a));

  return {
    month,
    monthLabel: formatMonthLabel(month),
    currentMonth: currentYm,
    availableMonths,
    settings: rawState.settings,
    categories: allCategories,
    kpis: {
      totalBalance,
      monthIncome,
      monthExpense,
      monthNet,
      savingsRate,
      dailyBurnRate,
      effectiveMonthlyCap,
      safeToSpendDaily,
      daysInMonth,
      elapsedDaysInMonth,
      remainingDaysInMonth
    },
    categoryBreakdown,
    sixMonthSeries,
    momComparison,
    insights,
    wallets,
    transactions,
    budgets,
    goals,
    commitments
  };
}

module.exports = {
  computeWalletBalances,
  buildAnalyticsState
};
