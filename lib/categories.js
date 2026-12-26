'use strict';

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

function getCategoriesByType(type) {
  if (type === 'expense') return EXPENSE_CATEGORIES;
  if (type === 'income') return INCOME_CATEGORIES;
  if (type === 'transfer') return TRANSFER_CATEGORIES;
  return ALL_CATEGORIES;
}

function isValidCategoryForType(categoryId, type) {
  const cat = CATEGORY_MAP.get(categoryId);
  if (!cat) return false;
  return cat.type === type;
}

module.exports = {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  TRANSFER_CATEGORIES,
  ALL_CATEGORIES,
  CATEGORY_MAP,
  getCategoryById,
  getCategoriesByType,
  isValidCategoryForType
};
