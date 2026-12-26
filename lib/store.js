'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { isValidCategoryForType } = require('./categories');
const { createDemoData } = require('./seed');

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ALLOWED_WALLET_TYPES = new Set([
  'cash',
  'bank',
  'ewallet',
  'card',
  'mobile_wallet',
  'instapay',
  'credit',
  'other'
]);
const ALLOWED_COMMITMENT_KINDS = new Set([
  'bill',
  'installment',
  'subscription',
  'rent'
]);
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
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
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
    settings,
    wallets,
    transactions,
    budgets,
    goals,
    commitments
  };
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function writeJsonAtomic(filePath, data) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });

  const tmpFile = `${filePath}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  const serialized = JSON.stringify(data, null, 2);

  try {
    fs.writeFileSync(tmpFile, serialized, 'utf8');

    const maxRetries = 5;
    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      try {
        fs.renameSync(tmpFile, filePath);
        return;
      } catch (err) {
        const transient = err && (err.code === 'EPERM' || err.code === 'EBUSY');
        if (!transient || attempt === maxRetries) {
          throw err;
        }
        await delay(20 * (attempt + 1));
      }
    }
  } catch (err) {
    try {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    } catch {
      // ignore cleanup error
    }
    throw err;
  }
}

function createStore(dataFile) {
  let queue = Promise.resolve();

  function enqueue(task) {
    const next = queue.then(task, task);
    queue = next.catch(() => {});
    return next;
  }

  async function ensureInitialized() {
    if (!fs.existsSync(dataFile)) {
      const seed = createDemoData();
      await writeJsonAtomic(dataFile, seed);
      return seed;
    }
    const raw = fs.readFileSync(dataFile, 'utf8');
    const parsed = safeJsonParse(raw);
    return validateFullDataset(parsed);
  }

  function readState() {
    return enqueue(() => ensureInitialized());
  }

  function mutate(mutator) {
    return enqueue(async () => {
      const current = await ensureInitialized();
      const draft = JSON.parse(JSON.stringify(current));
      const result = await mutator(draft);
      const nextState = result && result.state ? result.state : draft;
      await writeJsonAtomic(dataFile, nextState);
      return result && Object.prototype.hasOwnProperty.call(result, 'payload')
        ? result.payload
        : nextState;
    });
  }

  return {
    dataFile,
    readState,
    mutate
  };
}

module.exports = {
  ValidationError,
  assertNoPrototypePollution,
  safeJsonParse,
  isValidMonth,
  isValidDate,
  isValidHexColor,
  generateId,
  validateMoney,
  validateSettings,
  validateWalletInput,
  validateTransactionInput,
  validateBudgetInput,
  validateGoalInput,
  validateCommitmentInput,
  validateFullDataset,
  createStore
};
