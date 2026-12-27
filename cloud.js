'use strict';

(function initMasroufyCloud(root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  }
  if (root && typeof root === 'object') {
    root.MasroufyCloud = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function createMasroufyCloudFactory() {
  const DEFAULT_SUPABASE_URL = 'https://kgqxskgwcaluvgqcnrhl.supabase.co';
  const DEFAULT_SUPABASE_KEY = 'sb_publishable_DZDB1x4LpfT3lwB8vHjLhg_9vJfBQY7';

  const STORAGE_KEYS = Object.freeze({
    SESSION: 'masroufy_supabase_session_v1',
    STANDALONE_VAULT: 'masroufy_standalone_vault_v2',
    VAULT_CACHE_PREFIX: 'masroufy_vault_cache_',
    PENDING_SYNC_PREFIX: 'masroufy_pending_sync_',
    LAST_SYNC_PREFIX: 'masroufy_last_sync_'
  });

  // ==================== 1. Categories (Exact match with lib/categories.js) ====================
  const EXPENSE_CATEGORIES = Object.freeze([
    { id: 'food', label: 'أكل وشرب', color: '#F59E0B', type: 'expense' },
    { id: 'groceries', label: 'سوبر ماركت ومقاضي', color: '#84CC16', type: 'expense' },
    { id: 'transport', label: 'مواصلات وبنزين', color: '#38BDF8', type: 'expense' },
    { id: 'bills', label: 'فواتير ونت وكهرباء', color: '#A855F7', type: 'expense' },
    { id: 'housing', label: 'إيجار وسكن', color: '#EC4899', type: 'expense' },
    { id: 'health', label: 'صحة وأدوية', color: '#EF4444', type: 'expense' },
    { id: 'shopping', label: 'لبس ومشتريات', color: '#F97316', type: 'expense' },
    { id: 'entertainment', label: 'خروجات وترفيه', color: '#14B8A6', type: 'expense' },
    { id: 'education', label: 'تعليم وكورسات', color: '#6366F1', type: 'expense' },
    { id: 'installments', label: 'أقساط والتزامات', color: '#F43F5E', type: 'expense' },
    { id: 'savings', label: 'ادخار وأهداف', color: '#10B981', type: 'expense' },
    { id: 'other_expense', label: 'مصروفات تانية', color: '#94A3B8', type: 'expense' }
  ]);

  const INCOME_CATEGORIES = Object.freeze([
    { id: 'salary', label: 'مرتب شهري', color: '#10B981', type: 'income' },
    { id: 'freelance', label: 'شغل حر / فريلانس', color: '#22C55E', type: 'income' },
    { id: 'bonus', label: 'مكافأة / بونص', color: '#06B6D4', type: 'income' },
    { id: 'investment', label: 'عائد استثمار', color: '#3B82F6', type: 'income' },
    { id: 'other_income', label: 'دخل تاني', color: '#8B5CF6', type: 'income' }
  ]);

  const TRANSFER_CATEGORIES = Object.freeze([
    { id: 'transfer', label: 'تحويل بين المحافظ', color: '#38BDF8', type: 'transfer' }
  ]);

  const ALL_CATEGORIES = Object.freeze([
    ...EXPENSE_CATEGORIES,
    ...INCOME_CATEGORIES,
    ...TRANSFER_CATEGORIES
  ]);

  const CATEGORY_MAP = new Map(ALL_CATEGORIES.map((cat) => [cat.id, cat]));

  function getCategoryById(id) {
    return CATEGORY_MAP.get(id) || null;
  }

  function isValidCategoryForType(categoryId, type) {
    const cat = CATEGORY_MAP.get(categoryId);
    if (!cat) return false;
    return cat.type === type;
  }

  // ==================== 2. Seed & Date Helpers (Exact match with lib/seed.js) ====================
  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function getCurrentMonth(referenceDate = new Date()) {
    const y = referenceDate.getFullYear();
    const m = referenceDate.getMonth() + 1;
    return `${y}-${pad2(m)}`;
  }

  function getTodayIsoDate(refDate = new Date()) {
    const y = refDate.getFullYear();
    const m = pad2(refDate.getMonth() + 1);
    const d = pad2(refDate.getDate());
    return `${y}-${m}-${d}`;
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
      schemaVersion: 1,
      updatedAt: nowIso,
      settings: {
        currency: 'EGP',
        monthlyBudgetCap: 0,
        theme: 'light'
      },
      wallets: [
        {
          id: 'w_cash',
          name: 'كاش',
          type: 'cash',
          initialBalance: 0,
          color: '#2D6A4F',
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
      { id: 'w_cash', name: 'كاش', type: 'cash', initialBalance: 1800, color: '#10B981', createdAt: nowIso },
      { id: 'w_vodafone', name: 'فودافون كاش', type: 'ewallet', initialBalance: 1400, color: '#EF4444', createdAt: nowIso },
      { id: 'w_instapay', name: 'انستاباي CIB', type: 'bank', initialBalance: 9500, color: '#38BDF8', createdAt: nowIso },
      { id: 'w_bank', name: 'حساب بنكي الأهلي', type: 'bank', initialBalance: 22000, color: '#F59E0B', createdAt: nowIso }
    ];

    const transactions = [
      { id: 'tx_01', type: 'income', amount: 18500, category: 'salary', walletId: 'w_bank', toWalletId: null, date: makeDateInMonth(currentYm, 1, todayDay), note: 'مرتب الشهر الأساسي', createdAt: nowIso },
      { id: 'tx_02', type: 'income', amount: 4200, category: 'freelance', walletId: 'w_instapay', toWalletId: null, date: makeDateInMonth(currentYm, 5, todayDay), note: 'تصميم موقع لشركة ناشئة', createdAt: nowIso },
      { id: 'tx_03', type: 'transfer', amount: 3500, category: 'transfer', walletId: 'w_bank', toWalletId: 'w_instapay', date: makeDateInMonth(currentYm, 2, todayDay), note: 'تحويل لمصاريف الشهر على انستاباي', createdAt: nowIso },
      { id: 'tx_04', type: 'transfer', amount: 1500, category: 'transfer', walletId: 'w_instapay', toWalletId: 'w_cash', date: makeDateInMonth(currentYm, 3, todayDay), note: 'سحب كاش للمواصلات والبيت', createdAt: nowIso },
      { id: 'tx_05', type: 'expense', amount: 4500, category: 'housing', walletId: 'w_instapay', toWalletId: null, date: makeDateInMonth(currentYm, 1, todayDay), note: 'إيجار الشقة الشهري', createdAt: nowIso },
      { id: 'tx_06', type: 'expense', amount: 2200, category: 'groceries', walletId: 'w_instapay', toWalletId: null, date: makeDateInMonth(currentYm, 4, todayDay), note: 'طلبات البيت الشهرية من السوبر ماركت', createdAt: nowIso },
      { id: 'tx_07', type: 'expense', amount: 1950, category: 'food', walletId: 'w_cash', toWalletId: null, date: makeDateInMonth(currentYm, 7, todayDay), note: 'غداء وعشاء بره وطلبات أونلاين', createdAt: nowIso },
      { id: 'tx_08', type: 'expense', amount: 1250, category: 'food', walletId: 'w_vodafone', toWalletId: null, date: makeDateInMonth(currentYm, 12, todayDay), note: 'عزومة أصحاب وقهوة', createdAt: nowIso },
      { id: 'tx_09', type: 'expense', amount: 850, category: 'transport', walletId: 'w_cash', toWalletId: null, date: makeDateInMonth(currentYm, 9, todayDay), note: 'بنزين وأوبر ومواصلات الشغل', createdAt: nowIso },
      { id: 'tx_10', type: 'expense', amount: 950, category: 'bills', walletId: 'w_vodafone', toWalletId: null, date: makeDateInMonth(currentYm, 10, todayDay), note: 'فاتورة الغاز وشحن كارت الكهرباء', createdAt: nowIso },
      { id: 'tx_11', type: 'expense', amount: 600, category: 'entertainment', walletId: 'w_vodafone', toWalletId: null, date: makeDateInMonth(currentYm, 14, todayDay), note: 'سينما وخروجة الويك إند', createdAt: nowIso },
      { id: 'tx_12', type: 'income', amount: 18500, category: 'salary', walletId: 'w_bank', toWalletId: null, date: makeDateInMonth(m1, 1), note: 'مرتب الشهر', createdAt: nowIso },
      { id: 'tx_13', type: 'expense', amount: 4500, category: 'housing', walletId: 'w_instapay', toWalletId: null, date: makeDateInMonth(m1, 2), note: 'إيجار الشقة', createdAt: nowIso },
      { id: 'tx_14', type: 'expense', amount: 3400, category: 'food', walletId: 'w_cash', toWalletId: null, date: makeDateInMonth(m1, 15), note: 'أكل ومطاعم طول الشهر', createdAt: nowIso },
      { id: 'tx_15', type: 'expense', amount: 1850, category: 'installments', walletId: 'w_instapay', toWalletId: null, date: makeDateInMonth(m1, 18), note: 'قسط الموبايل الشهري', createdAt: nowIso },
      { id: 'tx_16', type: 'income', amount: 21000, category: 'salary', walletId: 'w_bank', toWalletId: null, date: makeDateInMonth(m2, 1), note: 'مرتب + بونص ربع سنوي', createdAt: nowIso },
      { id: 'tx_17', type: 'expense', amount: 9200, category: 'shopping', walletId: 'w_instapay', toWalletId: null, date: makeDateInMonth(m2, 12), note: 'لبس ومشتريات ضرورية', createdAt: nowIso },
      { id: 'tx_18', type: 'income', amount: 17500, category: 'salary', walletId: 'w_bank', toWalletId: null, date: makeDateInMonth(m3, 1), note: 'مرتب الشهر', createdAt: nowIso },
      { id: 'tx_19', type: 'expense', amount: 8600, category: 'housing', walletId: 'w_bank', toWalletId: null, date: makeDateInMonth(m3, 5), note: 'إيجار وصيانة دورية', createdAt: nowIso },
      { id: 'tx_20', type: 'income', amount: 19200, category: 'freelance', walletId: 'w_instapay', toWalletId: null, date: makeDateInMonth(m4, 3), note: 'مرتب ومشروع جانبي', createdAt: nowIso },
      { id: 'tx_21', type: 'expense', amount: 10400, category: 'health', walletId: 'w_bank', toWalletId: null, date: makeDateInMonth(m4, 19), note: 'كشف أسنان وعلاج وإيجار', createdAt: nowIso },
      { id: 'tx_22', type: 'income', amount: 16800, category: 'salary', walletId: 'w_bank', toWalletId: null, date: makeDateInMonth(m5, 1), note: 'مرتب الشهر', createdAt: nowIso },
      { id: 'tx_23', type: 'expense', amount: 9100, category: 'education', walletId: 'w_instapay', toWalletId: null, date: makeDateInMonth(m5, 14), note: 'كورس تخصصي ومصاريف البيت', createdAt: nowIso }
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
      { id: 'g_emergency', name: 'صندوق الطوارئ', targetAmount: 50000, savedAmount: 32500, deadline: makeDateInMonth(future8, 28), color: '#10B981', createdAt: nowIso },
      { id: 'g_laptop', name: 'لاب توب جديد للشغل', targetAmount: 35000, savedAmount: 18000, deadline: makeDateInMonth(future5, 20), color: '#38BDF8', createdAt: nowIso },
      { id: 'g_travel', name: 'رحلة ومصيف الصيف', targetAmount: 15000, savedAmount: 9000, deadline: makeDateInMonth(future3, 15), color: '#F59E0B', createdAt: nowIso }
    ];

    const commitments = [
      { id: 'c_rent', name: 'إيجار الشقة', title: 'إيجار الشقة', kind: 'rent', amount: 4500, category: 'housing', walletId: 'w_instapay', dueDay: 1, note: 'تحويل انستاباي لصاحب الشقة', lastPaidMonth: currentYm, createdAt: nowIso },
      { id: 'c_internet', name: 'اشتراك النت والموبايل', title: 'اشتراك النت والموبايل', kind: 'subscription', amount: 450, category: 'bills', walletId: 'w_vodafone', dueDay: 10, note: 'باقة النت المنزلي والموبايل', lastPaidMonth: m1, createdAt: nowIso },
      { id: 'c_phone_inst', name: 'قسط الموبايل', title: 'قسط الموبايل', kind: 'installment', amount: 1850, category: 'installments', walletId: 'w_instapay', dueDay: 18, note: 'قسط شهري ثابت', lastPaidMonth: m1, createdAt: nowIso },
      { id: 'c_electricity', name: 'فاتورة الكهرباء والمياه', title: 'فاتورة الكهرباء والمياه', kind: 'bill', amount: 650, category: 'bills', walletId: 'w_cash', dueDay: 22, note: 'فواتير المرافق الشهرية', lastPaidMonth: m1, createdAt: nowIso }
    ];

    return {
      version: 1,
      schemaVersion: 1,
      updatedAt: nowIso,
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

  // ==================== 3. Validation (Exact match with lib/store.js) ====================
  const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
  const ALLOWED_WALLET_TYPES = new Set([
    'cash', 'bank', 'ewallet', 'card', 'mobile_wallet', 'instapay', 'credit', 'other'
  ]);
  const ALLOWED_COMMITMENT_KINDS = new Set(['bill', 'installment', 'subscription', 'rent']);
  const ALLOWED_CURRENCIES = new Set(['EGP', 'SAR', 'AED', 'KWD', 'QAR', 'BHD', 'OMR', 'JOD', 'MAD', 'USD', 'EUR', 'GBP']);
  const ALLOWED_COUNTRIES = new Set(['EG', 'SA', 'AE', 'KW', 'QA', 'BH', 'OM', 'JO', 'MA', 'US', 'EU', 'GB']);
  const MAX_MONEY = 1e8;
  const MAX_RECEIPT_CHARS = 380000;

  class ValidationError extends Error {
    constructor(message, statusCode = 400) {
      super(message);
      this.name = 'ValidationError';
      this.statusCode = statusCode;
    }
  }

  function isPlainObject(value) {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      return false;
    }
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
  }

  function assertNoPrototypePollution(value, seen = new Set()) {
    if (value === null || typeof value !== 'object') return;
    if (seen.has(value)) return;
    seen.add(value);

    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i += 1) {
        assertNoPrototypePollution(value[i], seen);
      }
      return;
    }

    const keys = Object.getOwnPropertyNames(value);
    for (const key of keys) {
      if (FORBIDDEN_KEYS.has(key)) {
        throw new ValidationError('تم رفض البيانات لاحتوائها على مفاتيح غير آمنة', 400);
      }
      assertNoPrototypePollution(value[key], seen);
    }
  }

  function safeJsonParse(rawText) {
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      throw new ValidationError('ملف JSON غير صالح أو تالف', 400);
    }
    assertNoPrototypePollution(parsed);
    return parsed;
  }

  function isValidMonth(ym) {
    return typeof ym === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(ym);
  }

  function isValidDate(dateStr) {
    if (typeof dateStr !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(dateStr)) {
      return false;
    }
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() + 1 === m && dt.getDate() === d;
  }

  function isValidHexColor(color) {
    return typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color);
  }

  function generateId(prefix) {
    if (typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(6);
      globalThis.crypto.getRandomValues(bytes);
      const hex = Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
      return `${prefix}_${hex}`;
    }
    const rand = Math.random().toString(16).slice(2, 10) + Date.now().toString(16).slice(-4);
    return `${prefix}_${rand.slice(0, 12)}`;
  }

  function toCleanString(value, maxLen) {
    if (typeof value !== 'string') return '';
    return value.trim().slice(0, maxLen);
  }

  function validateMoney(value, { allowZero = false, allowNegative = false, label = 'المبلغ' } = {}) {
    const num = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(num)) {
      throw new ValidationError(`${label} يجب أن يكون رقماً صحيحاً`, 400);
    }
    if (!allowNegative && !allowZero && num <= 0) {
      throw new ValidationError(`${label} يجب أن يكون أكبر من صفر`, 400);
    }
    if (!allowNegative && allowZero && num < 0) {
      throw new ValidationError(`${label} لا يمكن أن يكون سالباً`, 400);
    }
    if (Math.abs(num) > MAX_MONEY) {
      throw new ValidationError(`${label} يتجاوز الحد الأقصى المسموح به`, 400);
    }
    return Math.round(num * 100) / 100;
  }

  function validateCustomCategoryInput(input) {
    if (!isPlainObject(input)) {
      throw new ValidationError('بيانات الفئة المخصصة غير صالحة', 400);
    }
    const label = toCleanString(input.label, 40);
    if (!label) {
      throw new ValidationError('اسم الفئة مطلوب', 400);
    }
    const type = input.type === 'income' ? 'income' : 'expense';
    const color = input.color !== undefined && isValidHexColor(input.color) ? input.color : '#C68B2C';
    const rawId = typeof input.id === 'string' && input.id.trim()
      ? input.id.trim().slice(0, 64)
      : generateId('cat');
    return { id: rawId, label, color, type };
  }

  function isCategoryAllowed(categoryId, type, customCategories = []) {
    if (isValidCategoryForType(categoryId, type)) return true;
    return Array.isArray(customCategories) && customCategories.some((c) => c.id === categoryId && c.type === type);
  }

  function validateSettings(input, current = {}) {
    if (!isPlainObject(input)) {
      throw new ValidationError('بيانات الإعدادات غير صالحة', 400);
    }
    assertNoPrototypePollution(input);

    const next = {
      country: typeof current.country === 'string' && ALLOWED_COUNTRIES.has(current.country) ? current.country : 'EG',
      currency: typeof current.currency === 'string' && ALLOWED_CURRENCIES.has(current.currency) ? current.currency : 'EGP',
      monthlyBudgetCap: Number.isFinite(current.monthlyBudgetCap) ? current.monthlyBudgetCap : 0,
      monthlyCaps: isPlainObject(current.monthlyCaps) ? { ...current.monthlyCaps } : {},
      customCategories: Array.isArray(current.customCategories) ? current.customCategories.map((c) => ({ ...c })) : [],
      theme: current.theme === 'light' ? 'light' : 'dark'
    };

    if (input.country !== undefined) {
      const ctry = String(input.country || '').trim().toUpperCase();
      if (!ALLOWED_COUNTRIES.has(ctry)) {
        throw new ValidationError('الدولة المختارة غير مدعومة', 400);
      }
      next.country = ctry;
    }

    if (input.currency !== undefined) {
      const cur = String(input.currency || '').trim().toUpperCase();
      if (!ALLOWED_CURRENCIES.has(cur)) {
        throw new ValidationError('العملة المختارة غير مدعومة', 400);
      }
      next.currency = cur;
    }

    if (input.monthlyBudgetCap !== undefined) {
      next.monthlyBudgetCap = validateMoney(input.monthlyBudgetCap, {
        allowZero: true,
        label: 'سقف المصروف الشهري'
      });
    }

    if (input.monthlyCaps !== undefined) {
      if (!isPlainObject(input.monthlyCaps)) {
        throw new ValidationError('سقوف الشهور غير صالحة', 400);
      }
      const cleanCaps = {};
      for (const [ym, val] of Object.entries(input.monthlyCaps)) {
        if (!isValidMonth(ym)) {
          throw new ValidationError('صيغة الشهر في السقف المخصص غير صالحة (YYYY-MM)', 400);
        }
        const capVal = validateMoney(val, { allowZero: true, label: 'سقف الشهر المخصص' });
        if (capVal > 0) cleanCaps[ym] = capVal;
      }
      next.monthlyCaps = cleanCaps;
    }

    if (input.monthCapUpdate !== undefined) {
      if (!isPlainObject(input.monthCapUpdate) || !isValidMonth(input.monthCapUpdate.month)) {
        throw new ValidationError('بيانات سقف الشهر المخصص غير صالحة', 400);
      }
      const capVal = validateMoney(input.monthCapUpdate.limit, { allowZero: true, label: 'سقف الشهر المخصص' });
      if (capVal > 0) {
        next.monthlyCaps[input.monthCapUpdate.month] = capVal;
      } else {
        delete next.monthlyCaps[input.monthCapUpdate.month];
      }
    }

    if (input.theme !== undefined) {
      if (input.theme !== 'dark' && input.theme !== 'light') {
        throw new ValidationError('المظهر يجب أن يكون داكن (dark) أو فاتح (light)', 400);
      }
      next.theme = input.theme;
    }

    if (input.customCategories !== undefined) {
      if (!Array.isArray(input.customCategories) || input.customCategories.length > 40) {
        throw new ValidationError('قائمة الفئات المخصصة غير صالحة', 400);
      }
      const seenIds = new Set();
      next.customCategories = input.customCategories.map((c) => {
        const cleanCat = validateCustomCategoryInput(c);
        if (seenIds.has(cleanCat.id)) {
          cleanCat.id = generateId('cat');
        }
        seenIds.add(cleanCat.id);
        return cleanCat;
      });
    }

    if (input.addCustomCategory !== undefined) {
      const cleanCat = validateCustomCategoryInput(input.addCustomCategory);
      const exists = next.customCategories.find(
        (c) => c.type === cleanCat.type && c.label.toLowerCase() === cleanCat.label.toLowerCase()
      );
      if (!exists) {
        if (next.customCategories.length >= 40) {
          throw new ValidationError('وصلت للحد الأقصى للفئات المخصصة (40)', 400);
        }
        while (next.customCategories.some((c) => c.id === cleanCat.id)) {
          cleanCat.id = generateId('cat');
        }
        next.customCategories.push(cleanCat);
      }
    }

    return next;
  }

  function validateWalletInput(input, existingId = null) {
    if (!isPlainObject(input)) {
      throw new ValidationError('بيانات المحفظة غير صالحة', 400);
    }
    assertNoPrototypePollution(input);

    const name = toCleanString(input.name, 60);
    if (!name) {
      throw new ValidationError('اسم المحفظة مطلوب', 400);
    }

    const type = typeof input.type === 'string' ? input.type.trim() : 'cash';
    if (!ALLOWED_WALLET_TYPES.has(type)) {
      throw new ValidationError('نوع المحفظة غير مدعوم', 400);
    }

    const initialBalance = input.initialBalance === undefined
      ? 0
      : validateMoney(input.initialBalance, { allowZero: true, label: 'الرصيد الافتتاحي' });

    const color = input.color !== undefined
      ? (isValidHexColor(input.color) ? input.color : null)
      : '#10B981';

    if (!color) {
      throw new ValidationError('لون المحفظة غير صالح', 400);
    }

    return {
      id: existingId || (typeof input.id === 'string' && input.id.trim() ? input.id.trim().slice(0, 64) : generateId('w')),
      name,
      type,
      initialBalance,
      color,
      createdAt: typeof input.createdAt === 'string' ? input.createdAt : new Date().toISOString()
    };
  }

  function validateTransactionInput(input, wallets, existingId = null, customCategories = []) {
    if (!isPlainObject(input)) {
      throw new ValidationError('بيانات العملية غير صالحة', 400);
    }
    assertNoPrototypePollution(input);

    const type = input.type;
    if (type !== 'expense' && type !== 'income' && type !== 'transfer') {
      throw new ValidationError('نوع العملية يجب أن يكون مصروف أو دخل أو تحويل', 400);
    }

    const amount = validateMoney(input.amount, { allowZero: false, label: 'المبلغ' });

    const category = type === 'transfer'
      ? (input.category || 'transfer')
      : input.category;

    if (!isCategoryAllowed(category, type, customCategories)) {
      throw new ValidationError('التصنيف المختار لا يتوافق مع نوع العملية', 400);
    }

    const walletSet = new Set(wallets.map((w) => w.id));
    if (typeof input.walletId !== 'string' || !walletSet.has(input.walletId)) {
      throw new ValidationError('المحفظة المختارة غير موجودة', 400);
    }

    let toWalletId = null;
    if (type === 'transfer') {
      if (typeof input.toWalletId !== 'string' || !walletSet.has(input.toWalletId)) {
        throw new ValidationError('محفظة الاستلام غير موجودة', 400);
      }
      if (input.toWalletId === input.walletId) {
        throw new ValidationError('لا يمكن التحويل من وإلى نفس المحفظة', 400);
      }
      toWalletId = input.toWalletId;
    }

    if (!isValidDate(input.date)) {
      throw new ValidationError('تاريخ العملية غير صالح (YYYY-MM-DD)', 400);
    }

    const title = toCleanString(input.title || '', 100);
    const note = toCleanString(input.note || '', 200);
    const recurring = Boolean(input.recurring);

    let currency = null;
    let originalAmount = null;
    let exchangeRate = null;
    if (input.currency !== undefined && input.currency !== null && input.currency !== '') {
      const cur = String(input.currency).trim().toUpperCase();
      if (!ALLOWED_CURRENCIES.has(cur)) {
        throw new ValidationError('عملة المعاملة غير مدعومة', 400);
      }
      currency = cur;
    }
    if (input.originalAmount !== undefined && input.originalAmount !== null && input.originalAmount !== '') {
      originalAmount = validateMoney(input.originalAmount, { allowZero: false, label: 'المبلغ بالعملة الأصلية' });
    }
    if (input.exchangeRate !== undefined && input.exchangeRate !== null && input.exchangeRate !== '') {
      const rateNum = Number(input.exchangeRate);
      if (!Number.isFinite(rateNum) || rateNum <= 0 || rateNum > 100000) {
        throw new ValidationError('سعر الصرف غير صالح', 400);
      }
      exchangeRate = Math.round(rateNum * 10000) / 10000;
    }

    let receiptImage = null;
    if (input.receiptImage !== undefined && input.receiptImage !== null && input.receiptImage !== '') {
      if (typeof input.receiptImage !== 'string' ||
          input.receiptImage.length > MAX_RECEIPT_CHARS ||
          !/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(input.receiptImage)) {
        throw new ValidationError('صورة الفاتورة غير صالحة أو كبيرة جداً (الحد الأقصى ~250KB)', 400);
      }
      receiptImage = input.receiptImage;
    }

    const out = {
      id: existingId || (typeof input.id === 'string' && input.id.trim() ? input.id.trim().slice(0, 64) : generateId('tx')),
      type,
      amount,
      category,
      walletId: input.walletId,
      toWalletId,
      date: input.date,
      title,
      note,
      recurring,
      createdAt: typeof input.createdAt === 'string' ? input.createdAt : new Date().toISOString()
    };
    if (currency) out.currency = currency;
    if (originalAmount !== null) out.originalAmount = originalAmount;
    if (exchangeRate !== null) out.exchangeRate = exchangeRate;
    if (receiptImage) out.receiptImage = receiptImage;
    return out;
  }

  function validateBudgetInput(input, existingId = null, customCategories = []) {
    if (!isPlainObject(input)) {
      throw new ValidationError('بيانات الميزانية غير صالحة', 400);
    }
    assertNoPrototypePollution(input);

    if (!isCategoryAllowed(input.category, 'expense', customCategories)) {
      throw new ValidationError('تصنيف الميزانية غير صالح', 400);
    }

    const limit = validateMoney(input.limit, { allowZero: false, label: 'حد الميزانية' });

    let month = null;
    if (input.month !== undefined && input.month !== null && input.month !== '') {
      if (!isValidMonth(input.month)) {
        throw new ValidationError('صيغة شهر الميزانية غير صالحة (YYYY-MM)', 400);
      }
      month = input.month;
    }

    const out = {
      id: existingId || (typeof input.id === 'string' && input.id.trim() ? input.id.trim().slice(0, 64) : generateId('b')),
      category: input.category,
      limit,
      createdAt: typeof input.createdAt === 'string' ? input.createdAt : new Date().toISOString()
    };
    if (month) out.month = month;
    return out;
  }

  function validateGoalInput(input, existingId = null) {
    if (!isPlainObject(input)) {
      throw new ValidationError('بيانات الهدف غير صالحة', 400);
    }
    assertNoPrototypePollution(input);

    const name = toCleanString(input.name, 80);
    if (!name) {
      throw new ValidationError('اسم الهدف الادخاري مطلوب', 400);
    }

    const targetAmount = validateMoney(input.targetAmount, { allowZero: false, label: 'المبلغ المستهدف' });
    const savedAmount = input.savedAmount === undefined
      ? 0
      : validateMoney(input.savedAmount, { allowZero: true, label: 'المبلغ المدخر' });

    let deadline = null;
    if (input.deadline !== undefined && input.deadline !== null && input.deadline !== '') {
      if (!isValidDate(input.deadline)) {
        throw new ValidationError('تاريخ استحقاق الهدف غير صالح', 400);
      }
      deadline = input.deadline;
    }

    const color = input.color !== undefined
      ? (isValidHexColor(input.color) ? input.color : null)
      : '#10B981';

    if (!color) {
      throw new ValidationError('لون الهدف غير صالح', 400);
    }

    return {
      id: existingId || (typeof input.id === 'string' && input.id.trim() ? input.id.trim().slice(0, 64) : generateId('g')),
      name,
      targetAmount,
      savedAmount,
      deadline,
      color,
      createdAt: typeof input.createdAt === 'string' ? input.createdAt : new Date().toISOString()
    };
  }

  function validateCommitmentInput(input, wallets, existingId = null) {
    if (!isPlainObject(input)) {
      throw new ValidationError('بيانات الالتزام غير صالحة', 400);
    }
    assertNoPrototypePollution(input);

    const rawName = input.name !== undefined ? input.name : input.title;
    const name = toCleanString(rawName, 80);
    if (!name) {
      throw new ValidationError('اسم الالتزام مطلوب', 400);
    }

    const amount = validateMoney(input.amount, { allowZero: false, label: 'مبلغ الالتزام' });

    if (!isValidCategoryForType(input.category, 'expense')) {
      throw new ValidationError('تصنيف الالتزام غير صالح', 400);
    }

    const walletSet = new Set(wallets.map((w) => w.id));
    if (typeof input.walletId !== 'string' || !walletSet.has(input.walletId)) {
      throw new ValidationError('المحفظة المختارة للالتزام غير موجودة', 400);
    }

    const dueDay = Number(input.dueDay);
    if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) {
      throw new ValidationError('يوم الاستحقاق يجب أن يكون رقماً صحيحاً بين 1 و 31', 400);
    }

    const kind = typeof input.kind === 'string' && ALLOWED_COMMITMENT_KINDS.has(input.kind.trim())
      ? input.kind.trim()
      : 'bill';
    const note = toCleanString(input.note || '', 200);

    let lastPaidMonth = null;
    if (input.lastPaidMonth !== undefined && input.lastPaidMonth !== null && input.lastPaidMonth !== '') {
      if (!isValidMonth(input.lastPaidMonth)) {
        throw new ValidationError('شهر آخر سداد غير صالح (YYYY-MM)', 400);
      }
      lastPaidMonth = input.lastPaidMonth;
    }

    return {
      id: existingId || (typeof input.id === 'string' && input.id.trim() ? input.id.trim().slice(0, 64) : generateId('c')),
      name,
      title: name,
      kind,
      amount,
      category: input.category,
      walletId: input.walletId,
      dueDay,
      note,
      lastPaidMonth,
      createdAt: typeof input.createdAt === 'string' ? input.createdAt : new Date().toISOString()
    };
  }

  function validateFullDataset(payload) {
    if (!isPlainObject(payload)) {
      throw new ValidationError('صيغة النسخة الاحتياطية غير صالحة', 400);
    }
    assertNoPrototypePollution(payload);

    if (!Array.isArray(payload.wallets) || payload.wallets.length === 0) {
      throw new ValidationError('يجب أن تحتوي البيانات على محفظة واحدة على الأقل', 400);
    }
    if (!Array.isArray(payload.transactions) || !Array.isArray(payload.budgets) ||
        !Array.isArray(payload.goals) || !Array.isArray(payload.commitments)) {
      throw new ValidationError('النسخة الاحتياطية تفتقد أحد الجداول الأساسية', 400);
    }

    const settings = validateSettings(payload.settings || {});

    const wallets = [];
    const walletIds = new Set();
    for (const w of payload.wallets) {
      const cleanWallet = validateWalletInput(w);
      if (walletIds.has(cleanWallet.id)) {
        throw new ValidationError('يوجد تكرار في معرّفات المحافظ', 400);
      }
      walletIds.add(cleanWallet.id);
      wallets.push(cleanWallet);
    }

    const transactions = [];
    const txIds = new Set();
    for (const tx of payload.transactions) {
      const cleanTx = validateTransactionInput(tx, wallets, null, settings.customCategories);
      if (txIds.has(cleanTx.id)) {
        throw new ValidationError('يوجد تكرار في معرّفات المعاملات', 400);
      }
      txIds.add(cleanTx.id);
      transactions.push(cleanTx);
    }

    const budgets = [];
    const budgetKeys = new Set();
    const budgetIds = new Set();
    for (const b of payload.budgets) {
      const cleanBudget = validateBudgetInput(b, null, settings.customCategories);
      const bKey = `${cleanBudget.category}::${cleanBudget.month || 'all'}`;
      if (budgetIds.has(cleanBudget.id) || budgetKeys.has(bKey)) {
        throw new ValidationError('يوجد تكرار في الميزانيات أو التصنيفات', 400);
      }
      budgetIds.add(cleanBudget.id);
      budgetKeys.add(bKey);
      budgets.push(cleanBudget);
    }

    const goals = [];
    const goalIds = new Set();
    for (const g of payload.goals) {
      const cleanGoal = validateGoalInput(g);
      if (goalIds.has(cleanGoal.id)) {
        throw new ValidationError('يوجد تكرار في معرّفات الأهداف', 400);
      }
      goalIds.add(cleanGoal.id);
      goals.push(cleanGoal);
    }

    const commitments = [];
    const commitmentIds = new Set();
    for (const c of payload.commitments) {
      const cleanCommitment = validateCommitmentInput(c, wallets);
      if (commitmentIds.has(cleanCommitment.id)) {
        throw new ValidationError('يوجد تكرار في معرّفات الالتزامات', 400);
      }
      commitmentIds.add(cleanCommitment.id);
      commitments.push(cleanCommitment);
    }

    return {
      version: 1,
      schemaVersion: 1,
      updatedAt: typeof payload.updatedAt === 'string' ? payload.updatedAt : new Date().toISOString(),
      settings,
      wallets,
      transactions,
      budgets,
      goals,
      commitments
    };
  }

  // ==================== 4. Analytics Engine (Exact match with lib/analytics.js) ====================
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

  // ==================== 5. Memory Storage Fallback & Supabase Error Mapping ====================
  function createMemoryStorage() {
    const map = new Map();
    return {
      getItem(k) {
        return map.has(k) ? map.get(k) : null;
      },
      setItem(k, v) {
        map.set(k, String(v));
      },
      removeItem(k) {
        map.delete(k);
      },
      clear() {
        map.clear();
      }
    };
  }

  function translateAuthError(rawMsg) {
    const msg = String(rawMsg || '').toLowerCase();
    if (msg.includes('invalid login credentials')) {
      return 'البريد الإلكتروني أو كلمة المرور غير صحيحة';
    }
    if (msg.includes('email not confirmed')) {
      return 'يرجى تأكيد بريدك الإلكتروني أولاً من رسالة التفعيل المرسلة لك';
    }
    if (msg.includes('user already registered') || msg.includes('already been registered')) {
      return 'هذا البريد الإلكتروني مسجل بالفعل — جرّب تسجيل الدخول';
    }
    if (msg.includes('password should be at least')) {
      return 'كلمة المرور يجب أن تكون 6 أحرف على الأقل';
    }
    if (msg.includes('unable to validate email') || msg.includes('invalid email')) {
      return 'صيغة البريد الإلكتروني غير صحيحة';
    }
    if (msg.includes('rate limit') || msg.includes('too many requests')) {
      return 'محاولات كثيرة متتالية — استنى دقيقة وجرّب تاني';
    }
    if (msg.includes('network') || msg.includes('failed to fetch')) {
      return 'تعذر الاتصال بالسحابة — تأكد من اتصالك بالإنترنت';
    }
    return rawMsg || 'تعذر إتمام العملية مع السحابة';
  }

  // ==================== 6. Cloud Client Instance Factory ====================
  function createCloudClient(customOptions = {}) {
    const supabaseUrl = (customOptions.supabaseUrl || DEFAULT_SUPABASE_URL).replace(/\/+$/, '');
    const publishableKey = customOptions.publishableKey || DEFAULT_SUPABASE_KEY;
    const storage = customOptions.storage ||
      (typeof globalThis !== 'undefined' && globalThis.localStorage ? globalThis.localStorage : createMemoryStorage());
    const getFetch = () => customOptions.fetch || (typeof globalThis !== 'undefined' ? globalThis.fetch.bind(globalThis) : null);

    let standaloneMode = Boolean(customOptions.standaloneMode);
    let localBackendChecked = false;
    let localBackendAvailable = false;
    let syncInProgress = false;
    const listeners = new Set();

    function emitChange() {
      const status = getStatus();
      listeners.forEach((fn) => {
        try {
          fn(status);
        } catch {
          // ignore subscriber errors
        }
      });
    }

    function onStatusChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    }

    // CRITICAL RULE: Unauthenticated requests send ONLY apikey (NEVER Authorization: Bearer sb_publishable_...)
    function buildUnauthHeaders(extra = {}) {
      return {
        apikey: publishableKey,
        'Content-Type': 'application/json',
        ...extra
      };
    }

    // Authenticated requests send BOTH apikey AND Authorization: Bearer <user_jwt>
    function buildAuthHeaders(accessToken, extra = {}) {
      if (!accessToken || String(accessToken).startsWith('sb_publishable_')) {
        throw new Error('لا يوجد رمز جلسة صالح للمصادقة السحابية');
      }
      return {
        apikey: publishableKey,
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        ...extra
      };
    }

    function readSavedSession() {
      try {
        const raw = storage.getItem(STORAGE_KEYS.SESSION);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed.access_token !== 'string' || !parsed.user || !parsed.user.id) {
          return null;
        }
        return parsed;
      } catch {
        return null;
      }
    }

    function saveSession(data) {
      const nowSec = Math.floor(Date.now() / 1000);
      const expiresAt = data.expires_at
        ? Number(data.expires_at)
        : (nowSec + (Number(data.expires_in) || 3600));

      const session = {
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        expires_at: expiresAt,
        user: {
          id: data.user.id,
          email: data.user.email || ''
        }
      };
      storage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(session));
      emitChange();
      return session;
    }

    function clearSession() {
      storage.removeItem(STORAGE_KEYS.SESSION);
      emitChange();
    }

    function isPendingSync(userId) {
      if (!userId) return false;
      return storage.getItem(STORAGE_KEYS.PENDING_SYNC_PREFIX + userId) === 'true';
    }

    function setPendingSync(userId, flag) {
      if (!userId) return;
      if (flag) {
        storage.setItem(STORAGE_KEYS.PENDING_SYNC_PREFIX + userId, 'true');
      } else {
        storage.removeItem(STORAGE_KEYS.PENDING_SYNC_PREFIX + userId);
      }
      emitChange();
    }

    function getLastSyncAt(userId) {
      if (!userId) return null;
      return storage.getItem(STORAGE_KEYS.LAST_SYNC_PREFIX + userId) || null;
    }

    function setLastSyncAt(userId, isoStr) {
      if (!userId) return;
      storage.setItem(STORAGE_KEYS.LAST_SYNC_PREFIX + userId, isoStr);
      emitChange();
    }

    function getStatus() {
      const session = readSavedSession();
      const userId = session && session.user ? session.user.id : null;
      const meta = session && session.user && session.user.user_metadata ? session.user.user_metadata : {};
      const username = (meta.username || meta.full_name || (session && session.user && session.user.email ? session.user.email.split('@')[0] : '') || '').trim();
      const pendingSync = userId ? isPendingSync(userId) : false;
      const lastSyncAt = userId ? getLastSyncAt(userId) : null;
      let mode = 'local';
      if (session) {
        mode = 'cloud';
      } else if (standaloneMode) {
        mode = 'standalone';
      }
      return {
        mode,
        isAuthenticated: Boolean(session),
        user: session ? session.user : null,
        username,
        pendingSync,
        syncInProgress,
        lastSyncAt,
        localBackendAvailable
      };
    }

    async function probeLocalBackend() {
      const hostname = typeof window !== 'undefined' && window.location ? window.location.hostname : '';
      const isKnownStaticHost = /\.(github\.io|workers\.dev|pages\.dev|vercel\.app|netlify\.app)$/i.test(hostname);
      const fetchFn = getFetch();
      if (!fetchFn || isKnownStaticHost) {
        localBackendChecked = true;
        localBackendAvailable = false;
        standaloneMode = true;
        emitChange();
        return false;
      }
      try {
        const res = await fetchFn('/api/health', {
          method: 'GET',
          headers: { Accept: 'application/json' }
        });
        const ct = (res.headers && typeof res.headers.get === 'function' ? res.headers.get('content-type') : '') || '';
        if (res.ok && ct.includes('application/json')) {
          const data = await res.json();
          localBackendAvailable = Boolean(data && data.ok);
        } else {
          localBackendAvailable = false;
        }
      } catch {
        localBackendAvailable = false;
      }
      localBackendChecked = true;
      if (!localBackendAvailable) {
        standaloneMode = true;
      }
      emitChange();
      return localBackendAvailable;
    }

    function setStandaloneMode(enabled) {
      standaloneMode = Boolean(enabled);
      emitChange();
    }

    function canIntercept() {
      const session = readSavedSession();
      return Boolean(session) || standaloneMode;
    }

    async function fetchLocalBackendBackup() {
      const fetchFn = getFetch();
      if (!fetchFn) return null;
      try {
        const res = await fetchFn('/api/backup/export', { method: 'GET' });
        if (!res.ok) return null;
        const text = await res.text();
        const parsed = safeJsonParse(text);
        return validateFullDataset(parsed);
      } catch {
        return null;
      }
    }

    function readCachedVault(userId = null) {
      const key = userId
        ? STORAGE_KEYS.VAULT_CACHE_PREFIX + userId
        : STORAGE_KEYS.STANDALONE_VAULT;
      try {
        const raw = storage.getItem(key);
        if (!raw) return null;
        const parsed = safeJsonParse(raw);
        return validateFullDataset(parsed);
      } catch {
        return null;
      }
    }

    function writeCachedVault(vaultData, userId = null) {
      const clean = validateFullDataset({
        ...vaultData,
        schemaVersion: 1,
        updatedAt: new Date().toISOString()
      });
      const key = userId
        ? STORAGE_KEYS.VAULT_CACHE_PREFIX + userId
        : STORAGE_KEYS.STANDALONE_VAULT;
      storage.setItem(key, JSON.stringify(clean));
      return clean;
    }

    function getActiveVault() {
      const session = readSavedSession();
      if (session && session.user && session.user.id) {
        const cached = readCachedVault(session.user.id);
        if (cached) return cached;
        return writeCachedVault(createEmptyData(), session.user.id);
      }
      const standalone = readCachedVault(null);
      if (standalone) return standalone;
      return writeCachedVault(createEmptyData(), null);
    }

    // ==================== Auth Methods ====================
    async function parseSupabaseResponse(res) {
      let data = null;
      try {
        const text = await res.text();
        data = text ? JSON.parse(text) : null;
      } catch {
        data = null;
      }
      if (!res.ok) {
        const errMsg = (data && (data.msg || data.error_description || data.message || data.error)) ||
          `خطأ من السحابة (${res.status})`;
        throw new Error(translateAuthError(errMsg));
      }
      return data;
    }

    async function signUp(email, password, options = {}) {
      const fetchFn = getFetch();
      if (!fetchFn) throw new Error('متصفحك لا يدعم الاتصال الشبكي');

      const cleanEmail = String(email || '').trim().toLowerCase();
      const cleanPassword = String(password || '');
      const cleanUsername = String(options.username || '').trim().slice(0, 50) || cleanEmail.split('@')[0];
      if (!cleanEmail || !cleanEmail.includes('@')) {
        throw new Error('اكتب بريداً إلكترونياً صحيحاً');
      }
      if (cleanPassword.length < 6) {
        throw new Error('كلمة المرور يجب أن تكون 6 أحرف على الأقل');
      }

      let redirectUrl = options.redirectTo || '';
      if (!redirectUrl && typeof window !== 'undefined' && window.location && /^https?:$/i.test(window.location.protocol)) {
        redirectUrl = `${window.location.origin}${window.location.pathname}`;
      }
      const signupUrl = redirectUrl
        ? `${supabaseUrl}/auth/v1/signup?redirect_to=${encodeURIComponent(redirectUrl)}`
        : `${supabaseUrl}/auth/v1/signup`;

      const res = await fetchFn(signupUrl, {
        method: 'POST',
        headers: buildUnauthHeaders(),
        body: JSON.stringify({
          email: cleanEmail,
          password: cleanPassword,
          data: {
            username: cleanUsername,
            full_name: cleanUsername
          }
        })
      });
      const data = await parseSupabaseResponse(res);

      if (data && data.access_token && data.user) {
        const session = saveSession(data);
        await pullCloudVault();
        return { confirmationRequired: false, session };
      }

      if (data && (data.id || data.user)) {
        const userObj = data.user || data;
        return {
          confirmationRequired: true,
          email: userObj.email || cleanEmail
        };
      }

      return { confirmationRequired: true, email: cleanEmail };
    }

    async function signIn(email, password, options = {}) {
      const fetchFn = getFetch();
      if (!fetchFn) throw new Error('متصفحك لا يدعم الاتصال الشبكي');

      const cleanEmail = String(email || '').trim().toLowerCase();
      const cleanPassword = String(password || '');
      if (!cleanEmail || !cleanEmail.includes('@')) {
        throw new Error('اكتب بريداً إلكترونياً صحيحاً');
      }
      if (!cleanPassword) {
        throw new Error('اكتب كلمة المرور');
      }

      const initialCandidate = options.initialData || null;

      const res = await fetchFn(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: buildUnauthHeaders(),
        body: JSON.stringify({ email: cleanEmail, password: cleanPassword })
      });
      const data = await parseSupabaseResponse(res);
      const session = saveSession(data);

      await pullCloudVault({ initialData: initialCandidate });
      return { session };
    }

    async function getValidSession() {
      const session = readSavedSession();
      if (!session) return null;

      const nowSec = Math.floor(Date.now() / 1000);
      if (session.expires_at && session.expires_at - nowSec > 60) {
        return session;
      }

      if (!session.refresh_token) {
        clearSession();
        return null;
      }

      const fetchFn = getFetch();
      if (!fetchFn) return session;

      try {
        const res = await fetchFn(`${supabaseUrl}/auth/v1/token?grant_type=refresh_token`, {
          method: 'POST',
          headers: buildUnauthHeaders(),
          body: JSON.stringify({ refresh_token: session.refresh_token })
        });
        if (!res.ok) {
          if (res.status === 400 || res.status === 401) {
            clearSession();
            return null;
          }
          return session;
        }
        const data = await res.json();
        return saveSession(data);
      } catch {
        // Offline while refreshing: return existing session so local cached operations keep working
        return session;
      }
    }

    async function signOut() {
      const session = readSavedSession();
      const fetchFn = getFetch();
      if (session && session.access_token && fetchFn) {
        try {
          await fetchFn(`${supabaseUrl}/auth/v1/logout`, {
            method: 'POST',
            headers: buildAuthHeaders(session.access_token)
          });
        } catch {
          // Best-effort network logout
        }
      }
      clearSession();
    }

    // ==================== Cloud Vault Pull & Push ====================
    async function pushCloudVault(vaultData) {
      const session = await getValidSession();
      if (!session || !session.user) {
        throw new Error('سجّل الدخول أولاً للمزامنة مع السحابة');
      }

      const cleanVault = writeCachedVault(vaultData, session.user.id);
      const fetchFn = getFetch();
      if (!fetchFn) {
        setPendingSync(session.user.id, true);
        return { synced: false, pendingSync: true, vault: cleanVault };
      }

      syncInProgress = true;
      emitChange();

      try {
        const res = await fetchFn(`${supabaseUrl}/rest/v1/user_vaults?on_conflict=user_id`, {
          method: 'POST',
          headers: buildAuthHeaders(session.access_token, {
            Prefer: 'resolution=merge-duplicates,return=representation'
          }),
          body: JSON.stringify({
            user_id: session.user.id,
            schema_version: 1,
            vault_data: cleanVault,
            updated_at: new Date().toISOString()
          })
        });

        if (!res.ok) {
          if (res.status === 401) {
            clearSession();
            throw new Error('انتهت صلاحية الجلسة — يرجى تسجيل الدخول مرة أخرى');
          }
          setPendingSync(session.user.id, true);
          let errBody = '';
          try { errBody = await res.text(); } catch { /* ignore */ }
          throw new Error(errBody || `فشل رفع البيانات للسحابة (${res.status})`);
        }

        const nowIso = new Date().toISOString();
        setPendingSync(session.user.id, false);
        setLastSyncAt(session.user.id, nowIso);
        return { synced: true, pendingSync: false, vault: cleanVault, syncedAt: nowIso };
      } catch (err) {
        if (readSavedSession()) {
          setPendingSync(session.user.id, true);
        }
        throw err;
      } finally {
        syncInProgress = false;
        emitChange();
      }
    }

    async function pullCloudVault(options = {}) {
      const session = await getValidSession();
      if (!session || !session.user) {
        return null;
      }

      // If local cache has unsynced offline changes, push them first so user never loses offline work!
      if (isPendingSync(session.user.id) && !options.forcePull) {
        const localUnsynced = readCachedVault(session.user.id);
        if (localUnsynced) {
          const pushed = await pushCloudVault(localUnsynced);
          return pushed.vault;
        }
      }

      const fetchFn = getFetch();
      if (!fetchFn) {
        return getActiveVault();
      }

      syncInProgress = true;
      emitChange();

      try {
        const res = await fetchFn(
          `${supabaseUrl}/rest/v1/user_vaults?user_id=eq.${encodeURIComponent(session.user.id)}&select=vault_data,revision,updated_at&limit=1`,
          {
            method: 'GET',
            headers: buildAuthHeaders(session.access_token)
          }
        );

        if (!res.ok) {
          if (res.status === 401) {
            clearSession();
            throw new Error('انتهت الجلسة السحابية — سجّل الدخول من جديد');
          }
          throw new Error(`تعذر جلب البيانات من السحابة (${res.status})`);
        }

        const rows = await res.json();
        if (Array.isArray(rows) && rows.length > 0 && rows[0] && rows[0].vault_data && Array.isArray(rows[0].vault_data.wallets)) {
          const validCloud = writeCachedVault(rows[0].vault_data, session.user.id);
          setPendingSync(session.user.id, false);
          setLastSyncAt(session.user.id, rows[0].updated_at || new Date().toISOString());
          return validCloud;
        }

        // Brand-new user with no cloud vault row yet -> start completely fresh from scratch!
        const seedToMigrate = options.initialData || createEmptyData();

        syncInProgress = false;
        const pushed = await pushCloudVault(seedToMigrate);
        return pushed.vault;
      } finally {
        syncInProgress = false;
        emitChange();
      }
    }

    async function syncNow() {
      const session = await getValidSession();
      if (!session || !session.user) {
        throw new Error('سجّل الدخول أولاً للمزامنة مع السحابة');
      }
      if (isPendingSync(session.user.id)) {
        const cached = getActiveVault();
        return pushCloudVault(cached);
      }
      const vault = await pullCloudVault();
      return { synced: true, vault };
    }

    async function pushLocalBackendToCloud() {
      const session = await getValidSession();
      if (!session || !session.user) {
        throw new Error('سجّل الدخول أولاً لرفع بيانات الكمبيوتر للسحابة');
      }
      let localData = await fetchLocalBackendBackup();
      if (!localData) {
        localData = readCachedVault(null);
      }
      if (!localData) {
        throw new Error('تعذر قراءة البيانات المحلية من السيرفر');
      }
      return pushCloudVault(localData);
    }

    async function persistMutation(nextState) {
      const session = readSavedSession();
      if (session && session.user && session.user.id) {
        const savedLocal = writeCachedVault(nextState, session.user.id);
        try {
          await pushCloudVault(savedLocal);
        } catch {
          // Offline resilience: local cache is already updated & pendingSync is flagged true
          setPendingSync(session.user.id, true);
        }
        return savedLocal;
      }
      return writeCachedVault(nextState, null);
    }

    // ==================== 7. Unified API Router (Mirrors server.js 100%) ====================
    async function request(rawUrl, options = {}) {
      const method = (options.method || 'GET').toUpperCase();
      const qIndex = rawUrl.indexOf('?');
      const rawPathname = qIndex === -1 ? rawUrl : rawUrl.slice(0, qIndex);
      const queryString = qIndex === -1 ? '' : rawUrl.slice(qIndex + 1);
      const searchParams = new URLSearchParams(queryString);

      let body = {};
      if (options.body !== undefined && options.body !== null) {
        if (typeof options.body === 'string') {
          body = options.body.trim() ? safeJsonParse(options.body) : {};
        } else {
          assertNoPrototypePollution(options.body);
          body = JSON.parse(JSON.stringify(options.body));
        }
      }

      if (method === 'GET' && rawPathname === '/api/health') {
        return { ok: true, app: 'masroufy-cloud', timestamp: new Date().toISOString() };
      }

      if (method === 'GET' && rawPathname === '/api/state') {
        const requestedMonth = searchParams.get('month');
        if (requestedMonth && !isValidMonth(requestedMonth)) {
          throw new ValidationError('صيغة الشهر غير صالحة (YYYY-MM)', 400);
        }
        const rawState = getActiveVault();
        return buildAnalyticsState(rawState, requestedMonth || getCurrentMonth());
      }

      if (method === 'GET' && rawPathname === '/api/backup/export') {
        return getActiveVault();
      }

      if (method === 'POST' && rawPathname === '/api/backup/import') {
        const validated = validateFullDataset(body);
        await persistMutation(validated);
        return { ok: true, message: 'تم استيراد النسخة الاحتياطية بنجاح' };
      }

      if (method === 'POST' && rawPathname === '/api/reset') {
        if (body.mode !== 'empty' && body.mode !== 'demo') {
          throw new ValidationError('وضع إعادة الضبط يجب أن يكون empty أو demo', 400);
        }
        const currentState = getActiveVault();
        const nextState = body.mode === 'empty' ? createEmptyData() : createDemoData();
        if (currentState && currentState.settings && currentState.settings.theme) {
          nextState.settings.theme = currentState.settings.theme;
        }
        await persistMutation(nextState);
        return { ok: true, mode: body.mode };
      }

      // Mutating routes operate on a cloned draft of active vault
      const state = JSON.parse(JSON.stringify(getActiveVault()));

      if (method === 'PATCH' && rawPathname === '/api/settings') {
        state.settings = validateSettings(body, state.settings);
        await persistMutation(state);
        return { settings: state.settings };
      }

      // Wallets
      if (method === 'POST' && rawPathname === '/api/wallets') {
        const item = validateWalletInput(body);
        if (state.wallets.some((w) => w.id === item.id)) {
          item.id = generateId('w');
        }
        state.wallets.push(item);
        await persistMutation(state);
        return { wallet: item };
      }

      let match = rawPathname.match(/^\/api\/wallets\/([^/]+)$/);
      if (match) {
        const walletId = decodeURIComponent(match[1]);
        if (method === 'PUT') {
          const idx = state.wallets.findIndex((w) => w.id === walletId);
          if (idx === -1) throw new ValidationError('المحفظة غير موجودة', 404);
          const existing = state.wallets[idx];
          const updated = validateWalletInput({
            ...existing,
            ...body,
            id: existing.id,
            createdAt: existing.createdAt
          }, existing.id);
          state.wallets[idx] = updated;
          await persistMutation(state);
          return { wallet: updated };
        }
        if (method === 'DELETE') {
          const idx = state.wallets.findIndex((w) => w.id === walletId);
          if (idx === -1) throw new ValidationError('المحفظة غير موجودة', 404);
          if (state.wallets.length <= 1) {
            throw new ValidationError('لا يمكن حذف آخر محفظة، لازم يكون فيه محفظة واحدة على الأقل', 409);
          }
          const usedInTx = state.transactions.some(
            (tx) => tx.walletId === walletId || tx.toWalletId === walletId
          );
          const usedInCommitments = state.commitments.some((c) => c.walletId === walletId);
          if (usedInTx || usedInCommitments) {
            throw new ValidationError('المحفظة مرتبطة بمعاملات أو التزامات مسجلة، احذفها الأول أو غيّر محفظتها', 409);
          }
          state.wallets.splice(idx, 1);
          await persistMutation(state);
          return { deletedId: walletId };
        }
      }

      // Transactions
      if (method === 'POST' && rawPathname === '/api/transactions') {
        const customCats = (state.settings && state.settings.customCategories) || [];
        const item = validateTransactionInput(body, state.wallets, null, customCats);
        if (state.transactions.some((tx) => tx.id === item.id)) {
          item.id = generateId('tx');
        }
        state.transactions.push(item);
        await persistMutation(state);
        return { transaction: item };
      }

      match = rawPathname.match(/^\/api\/transactions\/([^/]+)$/);
      if (match) {
        const txId = decodeURIComponent(match[1]);
        if (method === 'PUT') {
          const idx = state.transactions.findIndex((tx) => tx.id === txId);
          if (idx === -1) throw new ValidationError('المعاملة غير موجودة', 404);
          const existing = state.transactions[idx];
          const customCats = (state.settings && state.settings.customCategories) || [];
          const updated = validateTransactionInput({
            ...existing,
            ...body,
            id: existing.id,
            createdAt: existing.createdAt
          }, state.wallets, existing.id, customCats);
          state.transactions[idx] = updated;
          await persistMutation(state);
          return { transaction: updated };
        }
        if (method === 'DELETE') {
          const idx = state.transactions.findIndex((tx) => tx.id === txId);
          if (idx === -1) throw new ValidationError('المعاملة غير موجودة', 404);
          state.transactions.splice(idx, 1);
          await persistMutation(state);
          return { deletedId: txId };
        }
      }

      // Budgets
      if (method === 'POST' && rawPathname === '/api/budgets') {
        const customCats = (state.settings && state.settings.customCategories) || [];
        const clean = validateBudgetInput(body, null, customCats);
        const idx = state.budgets.findIndex(
          (b) => b.category === clean.category && (b.month || null) === (clean.month || null)
        );
        if (idx !== -1) {
          state.budgets[idx].limit = clean.limit;
          await persistMutation(state);
          return { budget: state.budgets[idx], updated: true };
        }
        if (state.budgets.some((b) => b.id === clean.id)) {
          clean.id = generateId('b');
        }
        state.budgets.push(clean);
        await persistMutation(state);
        return { budget: clean, updated: false };
      }

      match = rawPathname.match(/^\/api\/budgets\/([^/]+)$/);
      if (match) {
        const budgetId = decodeURIComponent(match[1]);
        if (method === 'PUT') {
          const idx = state.budgets.findIndex((b) => b.id === budgetId);
          if (idx === -1) throw new ValidationError('الميزانية غير موجودة', 404);
          const existing = state.budgets[idx];
          const customCats = (state.settings && state.settings.customCategories) || [];
          const updated = validateBudgetInput({
            ...existing,
            ...body,
            id: existing.id,
            createdAt: existing.createdAt
          }, existing.id, customCats);
          const duplicate = state.budgets.some(
            (b) => b.id !== budgetId && b.category === updated.category && (b.month || null) === (updated.month || null)
          );
          if (duplicate) {
            throw new ValidationError('يوجد ميزانية مسجلة بالفعل لهذا التصنيف', 409);
          }
          state.budgets[idx] = updated;
          await persistMutation(state);
          return { budget: updated };
        }
        if (method === 'DELETE') {
          const idx = state.budgets.findIndex((b) => b.id === budgetId);
          if (idx === -1) throw new ValidationError('الميزانية غير موجودة', 404);
          state.budgets.splice(idx, 1);
          await persistMutation(state);
          return { deletedId: budgetId };
        }
      }

      // Goals
      if (method === 'POST' && rawPathname === '/api/goals') {
        const item = validateGoalInput(body);
        if (state.goals.some((g) => g.id === item.id)) {
          item.id = generateId('g');
        }
        state.goals.push(item);
        await persistMutation(state);
        return { goal: item };
      }

      match = rawPathname.match(/^\/api\/goals\/([^/]+)\/deposit$/);
      if (match && method === 'POST') {
        const goalId = decodeURIComponent(match[1]);
        const goal = state.goals.find((g) => g.id === goalId);
        if (!goal) throw new ValidationError('الهدف الادخاري غير موجود', 404);

        const amount = validateMoney(body.amount, { allowZero: false, label: 'مبلغ الإيداع' });
        if (typeof body.walletId !== 'string' || !state.wallets.some((w) => w.id === body.walletId)) {
          throw new ValidationError('المحفظة المختارة غير موجودة', 400);
        }

        const date = body.date ? body.date : getTodayIsoDate();
        if (!isValidDate(date)) {
          throw new ValidationError('تاريخ الإيداع غير صالح', 400);
        }

        const note = typeof body.note === 'string' && body.note.trim()
          ? body.note.trim().slice(0, 200)
          : `إيداع في هدف: ${goal.name}`;

        goal.savedAmount = Math.round((goal.savedAmount + amount) * 100) / 100;

        const tx = validateTransactionInput({
          type: 'expense',
          amount,
          category: 'savings',
          walletId: body.walletId,
          date,
          title: `إيداع هدف: ${goal.name}`,
          note
        }, state.wallets);

        state.transactions.push(tx);
        await persistMutation(state);
        return { goal, transaction: tx };
      }

      match = rawPathname.match(/^\/api\/goals\/([^/]+)$/);
      if (match) {
        const goalId = decodeURIComponent(match[1]);
        if (method === 'PUT') {
          const idx = state.goals.findIndex((g) => g.id === goalId);
          if (idx === -1) throw new ValidationError('الهدف الادخاري غير موجود', 404);
          const existing = state.goals[idx];
          const updated = validateGoalInput({
            ...existing,
            ...body,
            id: existing.id,
            createdAt: existing.createdAt
          }, existing.id);
          state.goals[idx] = updated;
          await persistMutation(state);
          return { goal: updated };
        }
        if (method === 'DELETE') {
          const idx = state.goals.findIndex((g) => g.id === goalId);
          if (idx === -1) throw new ValidationError('الهدف الادخاري غير موجود', 404);
          state.goals.splice(idx, 1);
          await persistMutation(state);
          return { deletedId: goalId };
        }
      }

      // Commitments
      if (method === 'POST' && rawPathname === '/api/commitments') {
        const item = validateCommitmentInput(body, state.wallets);
        if (state.commitments.some((c) => c.id === item.id)) {
          item.id = generateId('c');
        }
        state.commitments.push(item);
        await persistMutation(state);
        return { commitment: item };
      }

      match = rawPathname.match(/^\/api\/commitments\/([^/]+)\/pay$/);
      if (match && method === 'POST') {
        const commitmentId = decodeURIComponent(match[1]);
        const commitment = state.commitments.find((c) => c.id === commitmentId);
        if (!commitment) throw new ValidationError('الالتزام غير موجود', 404);

        const currentYm = getCurrentMonth();
        const targetMonth = body.month ? body.month : currentYm;
        if (!isValidMonth(targetMonth)) {
          throw new ValidationError('صيغة الشهر غير صالحة (YYYY-MM)', 400);
        }

        if (commitment.lastPaidMonth === targetMonth) {
          throw new ValidationError('تم سداد هذا الالتزام بالفعل لهذا الشهر', 409);
        }

        const payWalletId = body.walletId || commitment.walletId;
        if (!state.wallets.some((w) => w.id === payWalletId)) {
          throw new ValidationError('المحفظة المختارة للسداد غير موجودة', 400);
        }

        let payDate;
        if (body.date) {
          if (!isValidDate(body.date)) {
            throw new ValidationError('تاريخ السداد غير صالح', 400);
          }
          payDate = body.date;
        } else if (targetMonth === currentYm) {
          payDate = getTodayIsoDate();
        } else {
          payDate = makeDateInMonth(targetMonth, commitment.dueDay);
        }

        commitment.lastPaidMonth = targetMonth;

        const tx = validateTransactionInput({
          type: 'expense',
          amount: commitment.amount,
          category: commitment.category,
          walletId: payWalletId,
          date: payDate,
          title: `سداد التزام: ${commitment.name}`,
          note: commitment.note || `سداد ${commitment.name} لشهر ${targetMonth}`
        }, state.wallets);

        state.transactions.push(tx);
        await persistMutation(state);
        return { commitment, transaction: tx };
      }

      match = rawPathname.match(/^\/api\/commitments\/([^/]+)$/);
      if (match) {
        const commitmentId = decodeURIComponent(match[1]);
        if (method === 'PUT') {
          const idx = state.commitments.findIndex((c) => c.id === commitmentId);
          if (idx === -1) throw new ValidationError('الالتزام غير موجود', 404);
          const existing = state.commitments[idx];
          const updated = validateCommitmentInput({
            ...existing,
            ...body,
            id: existing.id,
            createdAt: existing.createdAt
          }, state.wallets, existing.id);
          state.commitments[idx] = updated;
          await persistMutation(state);
          return { commitment: updated };
        }
        if (method === 'DELETE') {
          const idx = state.commitments.findIndex((c) => c.id === commitmentId);
          if (idx === -1) throw new ValidationError('الالتزام غير موجود', 404);
          state.commitments.splice(idx, 1);
          await persistMutation(state);
          return { deletedId: commitmentId };
        }
      }

      throw new ValidationError('المسار المطلوب غير موجود', 404);
    }

    async function consumeAuthHashFromUrl() {
      if (typeof window === 'undefined' || !window.location || !window.location.hash) return false;
      const hash = window.location.hash.replace(/^#/, '');
      if (!hash.includes('access_token=')) return false;
      const params = new URLSearchParams(hash);
      const accessToken = params.get('access_token');
      const refreshToken = params.get('refresh_token') || '';
      const expiresIn = Number(params.get('expires_in') || 3600);
      if (!accessToken) return false;

      const fetchFn = getFetch();
      if (!fetchFn) return false;
      try {
        const res = await fetchFn(`${supabaseUrl}/auth/v1/user`, {
          method: 'GET',
          headers: buildAuthHeaders(accessToken)
        });
        if (!res.ok) return false;
        const user = await res.json();
        saveSession({
          access_token: accessToken,
          refresh_token: refreshToken,
          expires_in: expiresIn,
          user
        });
        if (window.history && typeof window.history.replaceState === 'function') {
          window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
        }
        return true;
      } catch {
        return false;
      }
    }

    async function init() {
      await probeLocalBackend();
      await consumeAuthHashFromUrl();
      const session = await getValidSession();
      if (session) {
        try {
          await pullCloudVault();
        } catch {
          // Offline or temporary network issue: cached vault remains active
        }
      }
      return getStatus();
    }

    return {
      supabaseUrl,
      publishableKey,
      STORAGE_KEYS,
      init,
      probeLocalBackend,
      setStandaloneMode,
      canIntercept,
      getStatus,
      onStatusChange,
      signUp,
      signIn,
      signOut,
      getValidSession,
      pullCloudVault,
      pushCloudVault,
      syncNow,
      pushLocalBackendToCloud,
      getActiveVault,
      request,
      // Exported helpers for testing & parity verification
      createCloudClient,
      createMemoryStorage,
      createDemoData,
      createEmptyData,
      buildAnalyticsState,
      computeWalletBalances,
      validateFullDataset,
      ValidationError
    };
  }

  return createCloudClient();
});
