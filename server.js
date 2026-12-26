'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const {
  ValidationError,
  safeJsonParse,
  isValidMonth,
  isValidDate,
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
} = require('./lib/store');
const { getCurrentMonth, makeDateInMonth, createEmptyData, createDemoData } = require('./lib/seed');
const { buildAnalyticsState } = require('./lib/analytics');

const MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

function getTodayIsoDate(refDate = new Date()) {
  const y = refDate.getFullYear();
  const m = String(refDate.getMonth() + 1).padStart(2, '0');
  const d = String(refDate.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function setSecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
}

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  setSecurityHeaders(res);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(JSON.stringify(payload));
}

function sendError(res, statusCode, message) {
  sendJson(res, statusCode, { error: message });
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let aborted = false;

    req.on('data', (chunk) => {
      if (aborted) return;
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        aborted = true;
        reject(new ValidationError('حجم البيانات المرسلة يتجاوز الحد الأقصى (2 ميجابايت)', 413));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (aborted) return;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(safeJsonParse(raw));
      } catch (err) {
        reject(err);
      }
    });

    req.on('error', (err) => {
      if (!aborted) reject(err);
    });
  });
}

function resolveStaticPath(publicRoot, rawPathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(rawPathname);
  } catch {
    return { errorStatus: 400 };
  }

  if (decoded.includes('\0') || decoded.includes('\\')) {
    return { errorStatus: 403 };
  }

  const segments = decoded.split('/');
  if (segments.some((seg) => seg === '..')) {
    return { errorStatus: 403 };
  }

  const relativePath = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  const resolved = path.resolve(publicRoot, relativePath);
  const rootPrefix = publicRoot.endsWith(path.sep) ? publicRoot : publicRoot + path.sep;

  if (resolved !== publicRoot && !resolved.startsWith(rootPrefix)) {
    return { errorStatus: 403 };
  }

  return { filePath: resolved };
}

function serveStatic(res, publicRoot, rawPathname) {
  const { errorStatus, filePath } = resolveStaticPath(publicRoot, rawPathname);
  if (errorStatus) {
    sendError(res, errorStatus, 'غير مصرح بالوصول إلى هذا المسار');
    return;
  }

  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    sendError(res, 404, 'الملف غير موجود');
    return;
  }

  if (!stat.isFile()) {
    sendError(res, 404, 'الملف غير موجود');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const isServiceWorker = rawPathname === '/sw.js';

  setSecurityHeaders(res);
  res.writeHead(200, {
    'Content-Type': contentType,
    'Cache-Control': 'no-cache',
    ...(isServiceWorker ? { 'Service-Worker-Allowed': '/' } : {})
  });
  fs.createReadStream(filePath).pipe(res);
}

function createServer(options = {}) {
  const dataFile = path.resolve(options.dataFile || path.join(__dirname, 'data', 'finance.json'));
  const publicRoot = path.resolve(options.publicDir || path.join(__dirname, 'public'));
  const store = createStore(dataFile);

  const server = http.createServer(async (req, res) => {
    try {
      const rawUrl = req.url || '/';
      const qIndex = rawUrl.indexOf('?');
      const rawPathname = qIndex === -1 ? rawUrl : rawUrl.slice(0, qIndex);
      const queryString = qIndex === -1 ? '' : rawUrl.slice(qIndex + 1);
      const searchParams = new URLSearchParams(queryString);
      const method = (req.method || 'GET').toUpperCase();

      // Static files (non-/api routes)
      if (!rawPathname.startsWith('/api/') && rawPathname !== '/api') {
        if (method !== 'GET' && method !== 'HEAD') {
          sendError(res, 405, 'طريقة الطلب غير مدعومة');
          return;
        }
        serveStatic(res, publicRoot, rawPathname);
        return;
      }

      // API Routes
      if (method === 'GET' && rawPathname === '/api/health') {
        sendJson(res, 200, {
          ok: true,
          app: 'masroufy',
          timestamp: new Date().toISOString()
        });
        return;
      }

      if (method === 'GET' && rawPathname === '/api/state') {
        const requestedMonth = searchParams.get('month');
        if (requestedMonth && !isValidMonth(requestedMonth)) {
          sendError(res, 400, 'صيغة الشهر غير صالحة (YYYY-MM)');
          return;
        }
        const rawState = await store.readState();
        const analytics = buildAnalyticsState(rawState, requestedMonth || getCurrentMonth());
        sendJson(res, 200, analytics);
        return;
      }

      if (method === 'PATCH' && rawPathname === '/api/settings') {
        const body = await readJsonBody(req);
        const updatedSettings = await store.mutate((state) => {
          state.settings = validateSettings(body, state.settings);
          return { state, payload: state.settings };
        });
        sendJson(res, 200, { settings: updatedSettings });
        return;
      }

      // Wallets
      if (method === 'POST' && rawPathname === '/api/wallets') {
        const body = await readJsonBody(req);
        const wallet = await store.mutate((state) => {
          const item = validateWalletInput(body);
          if (state.wallets.some((w) => w.id === item.id)) {
            item.id = generateId('w');
          }
          state.wallets.push(item);
          return { state, payload: item };
        });
        sendJson(res, 201, { wallet });
        return;
      }

      let match = rawPathname.match(/^\/api\/wallets\/([^/]+)$/);
      if (match) {
        const walletId = decodeURIComponent(match[1]);
        if (method === 'PUT') {
          const body = await readJsonBody(req);
          const wallet = await store.mutate((state) => {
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
            return { state, payload: updated };
          });
          sendJson(res, 200, { wallet });
          return;
        }
        if (method === 'DELETE') {
          await store.mutate((state) => {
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
            return { state, payload: { deletedId: walletId } };
          });
          sendJson(res, 200, { deletedId: walletId });
          return;
        }
      }

      // Transactions
      if (method === 'POST' && rawPathname === '/api/transactions') {
        const body = await readJsonBody(req);
        const transaction = await store.mutate((state) => {
          const customCats = (state.settings && state.settings.customCategories) || [];
          const item = validateTransactionInput(body, state.wallets, null, customCats);
          if (state.transactions.some((tx) => tx.id === item.id)) {
            item.id = generateId('tx');
          }
          state.transactions.push(item);
          return { state, payload: item };
        });
        sendJson(res, 201, { transaction });
        return;
      }

      match = rawPathname.match(/^\/api\/transactions\/([^/]+)$/);
      if (match) {
        const txId = decodeURIComponent(match[1]);
        if (method === 'PUT') {
          const body = await readJsonBody(req);
          const transaction = await store.mutate((state) => {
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
            return { state, payload: updated };
          });
          sendJson(res, 200, { transaction });
          return;
        }
        if (method === 'DELETE') {
          await store.mutate((state) => {
            const idx = state.transactions.findIndex((tx) => tx.id === txId);
            if (idx === -1) throw new ValidationError('المعاملة غير موجودة', 404);
            state.transactions.splice(idx, 1);
            return { state, payload: { deletedId: txId } };
          });
          sendJson(res, 200, { deletedId: txId });
          return;
        }
      }

      // Budgets
      if (method === 'POST' && rawPathname === '/api/budgets') {
        const body = await readJsonBody(req);
        const result = await store.mutate((state) => {
          const customCats = (state.settings && state.settings.customCategories) || [];
          const clean = validateBudgetInput(body, null, customCats);
          const idx = state.budgets.findIndex(
            (b) => b.category === clean.category && (b.month || null) === (clean.month || null)
          );
          if (idx !== -1) {
            state.budgets[idx].limit = clean.limit;
            return { state, payload: { budget: state.budgets[idx], updated: true } };
          }
          if (state.budgets.some((b) => b.id === clean.id)) {
            clean.id = generateId('b');
          }
          state.budgets.push(clean);
          return { state, payload: { budget: clean, updated: false } };
        });
        sendJson(res, result.updated ? 200 : 201, result);
        return;
      }

      match = rawPathname.match(/^\/api\/budgets\/([^/]+)$/);
      if (match) {
        const budgetId = decodeURIComponent(match[1]);
        if (method === 'PUT') {
          const body = await readJsonBody(req);
          const budget = await store.mutate((state) => {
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
            return { state, payload: updated };
          });
          sendJson(res, 200, { budget });
          return;
        }
        if (method === 'DELETE') {
          await store.mutate((state) => {
            const idx = state.budgets.findIndex((b) => b.id === budgetId);
            if (idx === -1) throw new ValidationError('الميزانية غير موجودة', 404);
            state.budgets.splice(idx, 1);
            return { state, payload: { deletedId: budgetId } };
          });
          sendJson(res, 200, { deletedId: budgetId });
          return;
        }
      }

      // Goals
      if (method === 'POST' && rawPathname === '/api/goals') {
        const body = await readJsonBody(req);
        const goal = await store.mutate((state) => {
          const item = validateGoalInput(body);
          if (state.goals.some((g) => g.id === item.id)) {
            item.id = generateId('g');
          }
          state.goals.push(item);
          return { state, payload: item };
        });
        sendJson(res, 201, { goal });
        return;
      }

      match = rawPathname.match(/^\/api\/goals\/([^/]+)\/deposit$/);
      if (match && method === 'POST') {
        const goalId = decodeURIComponent(match[1]);
        const body = await readJsonBody(req);
        const result = await store.mutate((state) => {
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
          return { state, payload: { goal, transaction: tx } };
        });
        sendJson(res, 201, result);
        return;
      }

      match = rawPathname.match(/^\/api\/goals\/([^/]+)$/);
      if (match) {
        const goalId = decodeURIComponent(match[1]);
        if (method === 'PUT') {
          const body = await readJsonBody(req);
          const goal = await store.mutate((state) => {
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
            return { state, payload: updated };
          });
          sendJson(res, 200, { goal });
          return;
        }
        if (method === 'DELETE') {
          await store.mutate((state) => {
            const idx = state.goals.findIndex((g) => g.id === goalId);
            if (idx === -1) throw new ValidationError('الهدف الادخاري غير موجود', 404);
            state.goals.splice(idx, 1);
            return { state, payload: { deletedId: goalId } };
          });
          sendJson(res, 200, { deletedId: goalId });
          return;
        }
      }

      // Commitments
      if (method === 'POST' && rawPathname === '/api/commitments') {
        const body = await readJsonBody(req);
        const commitment = await store.mutate((state) => {
          const item = validateCommitmentInput(body, state.wallets);
          if (state.commitments.some((c) => c.id === item.id)) {
            item.id = generateId('c');
          }
          state.commitments.push(item);
          return { state, payload: item };
        });
        sendJson(res, 201, { commitment });
        return;
      }

      match = rawPathname.match(/^\/api\/commitments\/([^/]+)\/pay$/);
      if (match && method === 'POST') {
        const commitmentId = decodeURIComponent(match[1]);
        const body = await readJsonBody(req);
        const result = await store.mutate((state) => {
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
          return { state, payload: { commitment, transaction: tx } };
        });
        sendJson(res, 200, result);
        return;
      }

      match = rawPathname.match(/^\/api\/commitments\/([^/]+)$/);
      if (match) {
        const commitmentId = decodeURIComponent(match[1]);
        if (method === 'PUT') {
          const body = await readJsonBody(req);
          const commitment = await store.mutate((state) => {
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
            return { state, payload: updated };
          });
          sendJson(res, 200, { commitment });
          return;
        }
        if (method === 'DELETE') {
          await store.mutate((state) => {
            const idx = state.commitments.findIndex((c) => c.id === commitmentId);
            if (idx === -1) throw new ValidationError('الالتزام غير موجود', 404);
            state.commitments.splice(idx, 1);
            return { state, payload: { deletedId: commitmentId } };
          });
          sendJson(res, 200, { deletedId: commitmentId });
          return;
        }
      }

      // Backup Export / Import / Reset
      if (method === 'GET' && rawPathname === '/api/backup/export') {
        const rawState = await store.readState();
        const filename = `masroufy-backup-${getTodayIsoDate()}.json`;
        setSecurityHeaders(res);
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Cache-Control': 'no-store'
        });
        res.end(JSON.stringify(rawState, null, 2));
        return;
      }

      if (method === 'POST' && rawPathname === '/api/backup/import') {
        const body = await readJsonBody(req);
        const validated = validateFullDataset(body);
        await store.mutate(() => ({ state: validated, payload: { ok: true } }));
        sendJson(res, 200, { ok: true, message: 'تم استيراد النسخة الاحتياطية بنجاح' });
        return;
      }

      if (method === 'POST' && rawPathname === '/api/reset') {
        const body = await readJsonBody(req);
        if (body.mode !== 'empty' && body.mode !== 'demo') {
          sendError(res, 400, 'وضع إعادة الضبط يجب أن يكون empty أو demo');
          return;
        }
        await store.mutate((currentState) => {
          const nextState = body.mode === 'empty' ? createEmptyData() : createDemoData();
          if (currentState && currentState.settings && currentState.settings.theme) {
            nextState.settings.theme = currentState.settings.theme;
          }
          return { state: nextState, payload: { ok: true, mode: body.mode } };
        });
        sendJson(res, 200, { ok: true, mode: body.mode });
        return;
      }

      sendError(res, 404, 'المسار المطلوب غير موجود');
    } catch (err) {
      if (err instanceof ValidationError) {
        sendError(res, err.statusCode, err.message);
        return;
      }
      console.error('[Masroufy Server Error]', err);
      sendError(res, 500, 'حصل خطأ غير متوقع في السيرفر');
    }
  });

  return { server, store, dataFile, publicRoot };
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 4100;
  const host = '127.0.0.1';
  const { server } = createServer({ port });
  server.listen(port, host, () => {
    console.log(`Masroufy server running at http://${host}:${port}`);
  });
}

module.exports = { createServer };
