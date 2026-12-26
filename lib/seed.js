'use strict';

function pad2(n) {
  return String(n).padStart(2, '0');
}

function getCurrentMonth(referenceDate = new Date()) {
  const y = referenceDate.getFullYear();
  const m = referenceDate.getMonth() + 1;
  return `${y}-${pad2(m)}`;
}

function getDaysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

function shiftMonth(ym, delta) {
  const [yStr, mStr] = ym.split('-');
  const d = new Date(Number(yStr), Number(mStr) - 1 + delta, 1);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

function makeDateInMonth(ym, targetDay, maxDayInMonth = 31) {
  const [yStr, mStr] = ym.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const days = getDaysInMonth(year, month);
  const clamped = Math.max(1, Math.min(targetDay, days, maxDayInMonth));
  return `${year}-${pad2(month)}-${pad2(clamped)}`;
}

function createEmptyData(referenceDate = new Date()) {
  const nowIso = referenceDate.toISOString();
  return {
    version: 1,
    settings: {
      currency: 'EGP',
      monthlyBudgetCap: 0,
      theme: 'dark'
    },
    wallets: [
      {
        id: 'w_cash',
        name: 'كاش',
        type: 'cash',
        initialBalance: 0,
        color: '#10B981',
        createdAt: nowIso
      }
    ],
    transactions: [],
    budgets: [],
    goals: [],
    commitments: []
  };
}

function createDemoData(referenceDate = new Date()) {
  const currentYm = getCurrentMonth(referenceDate);
  const todayDay = referenceDate.getDate();
  const nowIso = referenceDate.toISOString();

  const m1 = shiftMonth(currentYm, -1);
  const m2 = shiftMonth(currentYm, -2);
  const m3 = shiftMonth(currentYm, -3);
  const m4 = shiftMonth(currentYm, -4);
  const m5 = shiftMonth(currentYm, -5);

  const wallets = [
    {
      id: 'w_cash',
      name: 'كاش',
      type: 'cash',
      initialBalance: 1800,
      color: '#10B981',
      createdAt: nowIso
    },
    {
      id: 'w_vodafone',
      name: 'فودافون كاش',
      type: 'ewallet',
      initialBalance: 1400,
      color: '#EF4444',
      createdAt: nowIso
    },
    {
      id: 'w_instapay',
      name: 'انستاباي CIB',
      type: 'bank',
      initialBalance: 9500,
      color: '#38BDF8',
      createdAt: nowIso
    },
    {
      id: 'w_bank',
      name: 'حساب بنكي الأهلي',
      type: 'bank',
      initialBalance: 22000,
      color: '#F59E0B',
      createdAt: nowIso
    }
  ];

  // Transactions span current month + 5 prior months (~22 realistic transactions).
  // Current month expenses are calibrated with budgets below:
  // food: 3200 / 3000 (exceeded), groceries: 2200 / 2500 (warning),
  // transport: 850 / 1500 (ok), bills: 950 / 1400 (ok), entertainment: 600 / 1200 (ok).
  const transactions = [
    // Current month (m0)
    {
      id: 'tx_01',
      type: 'income',
      amount: 18500,
      category: 'salary',
      walletId: 'w_bank',
      toWalletId: null,
      date: makeDateInMonth(currentYm, 1, todayDay),
      note: 'مرتب الشهر الأساسي',
      createdAt: nowIso
    },
    {
      id: 'tx_02',
      type: 'income',
      amount: 4200,
      category: 'freelance',
      walletId: 'w_instapay',
      toWalletId: null,
      date: makeDateInMonth(currentYm, 5, todayDay),
      note: 'تصميم موقع لشركة ناشئة',
      createdAt: nowIso
    },
    {
      id: 'tx_03',
      type: 'transfer',
      amount: 3500,
      category: 'transfer',
      walletId: 'w_bank',
      toWalletId: 'w_instapay',
      date: makeDateInMonth(currentYm, 2, todayDay),
      note: 'تحويل لمصاريف الشهر على انستاباي',
      createdAt: nowIso
    },
    {
      id: 'tx_04',
      type: 'transfer',
      amount: 1500,
      category: 'transfer',
      walletId: 'w_instapay',
      toWalletId: 'w_cash',
      date: makeDateInMonth(currentYm, 3, todayDay),
      note: 'سحب كاش للمواصلات والبيت',
      createdAt: nowIso
    },
    {
      id: 'tx_05',
      type: 'expense',
      amount: 4500,
      category: 'housing',
      walletId: 'w_instapay',
      toWalletId: null,
      date: makeDateInMonth(currentYm, 1, todayDay),
      note: 'إيجار الشقة الشهري',
      createdAt: nowIso
    },
    {
      id: 'tx_06',
      type: 'expense',
      amount: 2200,
      category: 'groceries',
      walletId: 'w_instapay',
      toWalletId: null,
      date: makeDateInMonth(currentYm, 4, todayDay),
      note: 'طلبات البيت الشهرية من السوبر ماركت',
      createdAt: nowIso
    },
    {
      id: 'tx_07',
      type: 'expense',
      amount: 1950,
      category: 'food',
      walletId: 'w_cash',
      toWalletId: null,
      date: makeDateInMonth(currentYm, 7, todayDay),
      note: 'غداء وعشاء بره وطلبات أونلاين',
      createdAt: nowIso
    },
    {
      id: 'tx_08',
      type: 'expense',
      amount: 1250,
      category: 'food',
      walletId: 'w_vodafone',
      toWalletId: null,
      date: makeDateInMonth(currentYm, 12, todayDay),
      note: 'عزومة أصحاب وقهوة',
      createdAt: nowIso
    },
    {
      id: 'tx_09',
      type: 'expense',
      amount: 850,
      category: 'transport',
      walletId: 'w_cash',
      toWalletId: null,
      date: makeDateInMonth(currentYm, 9, todayDay),
      note: 'بنزين وأوبر ومواصلات الشغل',
      createdAt: nowIso
    },
    {
      id: 'tx_10',
      type: 'expense',
      amount: 950,
      category: 'bills',
      walletId: 'w_vodafone',
      toWalletId: null,
      date: makeDateInMonth(currentYm, 10, todayDay),
      note: 'فاتورة الغاز وشحن كارت الكهرباء',
      createdAt: nowIso
    },
    {
      id: 'tx_11',
      type: 'expense',
      amount: 600,
      category: 'entertainment',
      walletId: 'w_vodafone',
      toWalletId: null,
      date: makeDateInMonth(currentYm, 14, todayDay),
      note: 'سينما وخروجة الويك إند',
      createdAt: nowIso
    },
    // Month -1
    {
      id: 'tx_12',
      type: 'income',
      amount: 18500,
      category: 'salary',
      walletId: 'w_bank',
      toWalletId: null,
      date: makeDateInMonth(m1, 1),
      note: 'مرتب الشهر',
      createdAt: nowIso
    },
    {
      id: 'tx_13',
      type: 'expense',
      amount: 4500,
      category: 'housing',
      walletId: 'w_instapay',
      toWalletId: null,
      date: makeDateInMonth(m1, 2),
      note: 'إيجار الشقة',
      createdAt: nowIso
    },
    {
      id: 'tx_14',
      type: 'expense',
      amount: 3400,
      category: 'food',
      walletId: 'w_cash',
      toWalletId: null,
      date: makeDateInMonth(m1, 15),
      note: 'أكل ومطاعم طول الشهر',
      createdAt: nowIso
    },
    {
      id: 'tx_15',
      type: 'expense',
      amount: 1850,
      category: 'installments',
      walletId: 'w_instapay',
      toWalletId: null,
      date: makeDateInMonth(m1, 18),
      note: 'قسط الموبايل الشهري',
      createdAt: nowIso
    },
    // Month -2
    {
      id: 'tx_16',
      type: 'income',
      amount: 21000,
      category: 'salary',
      walletId: 'w_bank',
      toWalletId: null,
      date: makeDateInMonth(m2, 1),
      note: 'مرتب + بونص ربع سنوي',
      createdAt: nowIso
    },
    {
      id: 'tx_17',
      type: 'expense',
      amount: 9200,
      category: 'shopping',
      walletId: 'w_instapay',
      toWalletId: null,
      date: makeDateInMonth(m2, 12),
      note: 'لبس ومشتريات ضرورية',
      createdAt: nowIso
    },
    // Month -3
    {
      id: 'tx_18',
      type: 'income',
      amount: 17500,
      category: 'salary',
      walletId: 'w_bank',
      toWalletId: null,
      date: makeDateInMonth(m3, 1),
      note: 'مرتب الشهر',
      createdAt: nowIso
    },
    {
      id: 'tx_19',
      type: 'expense',
      amount: 8600,
      category: 'housing',
      walletId: 'w_bank',
      toWalletId: null,
      date: makeDateInMonth(m3, 5),
      note: 'إيجار وصيانة دورية',
      createdAt: nowIso
    },
    // Month -4
    {
      id: 'tx_20',
      type: 'income',
      amount: 19200,
      category: 'freelance',
      walletId: 'w_instapay',
      toWalletId: null,
      date: makeDateInMonth(m4, 3),
      note: 'مرتب ومشروع جانبي',
      createdAt: nowIso
    },
    {
      id: 'tx_21',
      type: 'expense',
      amount: 10400,
      category: 'health',
      walletId: 'w_bank',
      toWalletId: null,
      date: makeDateInMonth(m4, 19),
      note: 'كشف أسنان وعلاج وإيجار',
      createdAt: nowIso
    },
    // Month -5
    {
      id: 'tx_22',
      type: 'income',
      amount: 16800,
      category: 'salary',
      walletId: 'w_bank',
      toWalletId: null,
      date: makeDateInMonth(m5, 1),
      note: 'مرتب الشهر',
      createdAt: nowIso
    },
    {
      id: 'tx_23',
      type: 'expense',
      amount: 9100,
      category: 'education',
      walletId: 'w_instapay',
      toWalletId: null,
      date: makeDateInMonth(m5, 14),
      note: 'كورس تخصصي ومصاريف البيت',
      createdAt: nowIso
    }
  ];

  const budgets = [
    { id: 'b_food', category: 'food', limit: 3000, createdAt: nowIso },
    { id: 'b_groceries', category: 'groceries', limit: 2500, createdAt: nowIso },
    { id: 'b_transport', category: 'transport', limit: 1500, createdAt: nowIso },
    { id: 'b_bills', category: 'bills', limit: 1400, createdAt: nowIso },
    { id: 'b_entertainment', category: 'entertainment', limit: 1200, createdAt: nowIso }
  ];

  const future3 = shiftMonth(currentYm, 3);
  const future5 = shiftMonth(currentYm, 5);
  const future8 = shiftMonth(currentYm, 8);

  const goals = [
    {
      id: 'g_emergency',
      name: 'صندوق الطوارئ',
      targetAmount: 50000,
      savedAmount: 32500,
      deadline: makeDateInMonth(future8, 28),
      color: '#10B981',
      createdAt: nowIso
    },
    {
      id: 'g_laptop',
      name: 'لاب توب جديد للشغل',
      targetAmount: 35000,
      savedAmount: 18000,
      deadline: makeDateInMonth(future5, 20),
      color: '#38BDF8',
      createdAt: nowIso
    },
    {
      id: 'g_travel',
      name: 'رحلة ومصيف الصيف',
      targetAmount: 15000,
      savedAmount: 9000,
      deadline: makeDateInMonth(future3, 15),
      color: '#F59E0B',
      createdAt: nowIso
    }
  ];

  const commitments = [
    {
      id: 'c_rent',
      name: 'إيجار الشقة',
      title: 'إيجار الشقة',
      kind: 'rent',
      amount: 4500,
      category: 'housing',
      walletId: 'w_instapay',
      dueDay: 1,
      note: 'تحويل انستاباي لصاحب الشقة',
      lastPaidMonth: currentYm,
      createdAt: nowIso
    },
    {
      id: 'c_internet',
      name: 'اشتراك النت والموبايل',
      title: 'اشتراك النت والموبايل',
      kind: 'subscription',
      amount: 450,
      category: 'bills',
      walletId: 'w_vodafone',
      dueDay: 10,
      note: 'باقة النت المنزلي والموبايل',
      lastPaidMonth: m1,
      createdAt: nowIso
    },
    {
      id: 'c_phone_inst',
      name: 'قسط الموبايل',
      title: 'قسط الموبايل',
      kind: 'installment',
      amount: 1850,
      category: 'installments',
      walletId: 'w_instapay',
      dueDay: 18,
      note: 'قسط شهري ثابت',
      lastPaidMonth: m1,
      createdAt: nowIso
    },
    {
      id: 'c_electricity',
      name: 'فاتورة الكهرباء والمياه',
      title: 'فاتورة الكهرباء والمياه',
      kind: 'bill',
      amount: 650,
      category: 'bills',
      walletId: 'w_cash',
      dueDay: 22,
      note: 'فواتير المرافق الشهرية',
      lastPaidMonth: m1,
      createdAt: nowIso
    }
  ];

  return {
    version: 1,
    settings: {
      currency: 'EGP',
      monthlyBudgetCap: 15000,
      theme: 'dark'
    },
    wallets,
    transactions,
    budgets,
    goals,
    commitments
  };
}

module.exports = {
  getCurrentMonth,
  getDaysInMonth,
  shiftMonth,
  makeDateInMonth,
  createEmptyData,
  createDemoData
};
