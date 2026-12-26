'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../server');
const { getCurrentMonth } = require('../lib/seed');

function makeTempEnv() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'masroufy-test-'));
  const dataFile = path.join(dir, 'data', 'finance.json');
  const publicDir = path.join(__dirname, '..', 'public');
  return { dir, dataFile, publicDir };
}

async function startTestServer(dataFile, publicDir) {
  const { server } = createServer({ dataFile, publicDir });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return { server, port: addr.port, baseUrl };
}

function rawRequest(port, method, reqPath, rawBody = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        method,
        path: reqPath,
        headers: {
          ...(rawBody !== null ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(rawBody) } : {}),
          ...headers
        }
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let json = null;
          if ((res.headers['content-type'] || '').includes('application/json')) {
            try {
              json = JSON.parse(text);
            } catch {
              json = null;
            }
          }
          resolve({ status: res.statusCode, headers: res.headers, text, json });
        });
      }
    );
    req.on('error', reject);
    if (rawBody !== null) req.write(rawBody);
    req.end();
  });
}

async function apiJson(port, method, reqPath, bodyObj = null) {
  const raw = bodyObj !== null ? JSON.stringify(bodyObj) : null;
  return rawRequest(port, method, reqPath, raw);
}

test('1. Auto-seed on first load and persist mutations across server restarts', async (t) => {
  const { dir, dataFile, publicDir } = makeTempEnv();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  let srv = await startTestServer(dataFile, publicDir);
  const res1 = await apiJson(srv.port, 'GET', '/api/state');
  assert.equal(res1.status, 200);
  assert.equal(fs.existsSync(dataFile), true);
  assert.equal(res1.json.wallets.length, 4);
  assert.ok(res1.json.transactions.length >= 20);
  assert.equal(res1.json.budgets.length, 5);
  assert.equal(res1.json.goals.length, 3);
  assert.equal(res1.json.commitments.length, 4);

  const paidCommitments = res1.json.commitments.filter((c) => c.isPaidThisMonth);
  const unpaidCommitments = res1.json.commitments.filter((c) => !c.isPaidThisMonth);
  assert.equal(paidCommitments.length, 1);
  assert.equal(unpaidCommitments.length, 3);

  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const addRes = await apiJson(srv.port, 'POST', '/api/transactions', {
    type: 'expense',
    amount: 275,
    category: 'food',
    walletId: 'w_cash',
    date: todayStr,
    title: 'عشاء تجريبي مستمر',
    note: 'اختبار الحفظ'
  });
  assert.equal(addRes.status, 201);
  const createdTxId = addRes.json.transaction.id;

  await new Promise((resolve) => srv.server.close(resolve));

  // Restart server pointing to the same dataFile
  srv = await startTestServer(dataFile, publicDir);
  t.after(() => new Promise((resolve) => srv.server.close(resolve)));

  const res2 = await apiJson(srv.port, 'GET', '/api/state');
  assert.equal(res2.status, 200);
  const found = res2.json.transactions.find((tx) => tx.id === createdTxId);
  assert.ok(found, 'Added transaction must persist across server restarts');
  assert.equal(found.amount, 275);
  assert.equal(found.title, 'عشاء تجريبي مستمر');
});

test('2. Wallet balance math across income, expense, and transfers', async (t) => {
  const { dir, dataFile, publicDir } = makeTempEnv();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const srv = await startTestServer(dataFile, publicDir);
  t.after(() => new Promise((resolve) => srv.server.close(resolve)));

  const before = (await apiJson(srv.port, 'GET', '/api/state')).json;
  const totalBefore = before.kpis.totalBalance;
  const bankBefore = before.wallets.find((w) => w.id === 'w_bank').balance;
  const cashBefore = before.wallets.find((w) => w.id === 'w_cash').balance;

  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

  const trRes = await apiJson(srv.port, 'POST', '/api/transactions', {
    type: 'transfer',
    amount: 1200,
    category: 'transfer',
    walletId: 'w_bank',
    toWalletId: 'w_cash',
    date: todayStr,
    title: 'تحويل اختبار'
  });
  assert.equal(trRes.status, 201);

  const after = (await apiJson(srv.port, 'GET', '/api/state')).json;
  const bankAfter = after.wallets.find((w) => w.id === 'w_bank').balance;
  const cashAfter = after.wallets.find((w) => w.id === 'w_cash').balance;

  assert.equal(after.kpis.totalBalance, totalBefore);
  assert.equal(bankAfter, bankBefore - 1200);
  assert.equal(cashAfter, cashBefore + 1200);
});

test('3. Transaction validation rejections', async (t) => {
  const { dir, dataFile, publicDir } = makeTempEnv();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const srv = await startTestServer(dataFile, publicDir);
  t.after(() => new Promise((resolve) => srv.server.close(resolve)));

  const validDate = `${getCurrentMonth()}-01`;
  const badPayloads = [
    { type: 'expense', amount: 0, category: 'food', walletId: 'w_cash', date: validDate },
    { type: 'expense', amount: -50, category: 'food', walletId: 'w_cash', date: validDate },
    { type: 'expense', amount: 1e9, category: 'food', walletId: 'w_cash', date: validDate },
    { type: 'expense', amount: 100, category: 'food', walletId: 'w_cash', date: '2026-02-30' },
    { type: 'expense', amount: 100, category: 'salary', walletId: 'w_cash', date: validDate },
    { type: 'expense', amount: 100, category: 'food', walletId: 'w_missing', date: validDate },
    { type: 'transfer', amount: 100, category: 'transfer', walletId: 'w_cash', toWalletId: 'w_cash', date: validDate },
    { type: 'transfer', amount: 100, category: 'transfer', walletId: 'w_cash', date: validDate }
  ];

  for (const payload of badPayloads) {
    const res = await apiJson(srv.port, 'POST', '/api/transactions', payload);
    assert.equal(res.status, 400, `Expected 400 for payload: ${JSON.stringify(payload)}`);
    assert.ok(res.json && typeof res.json.error === 'string');
  }
});

test('4. Wallet delete 409 guard (referenced wallet & last wallet)', async (t) => {
  const { dir, dataFile, publicDir } = makeTempEnv();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const srv = await startTestServer(dataFile, publicDir);
  t.after(() => new Promise((resolve) => srv.server.close(resolve)));

  // Referenced wallet cannot be deleted
  const delUsed = await apiJson(srv.port, 'DELETE', '/api/wallets/w_cash');
  assert.equal(delUsed.status, 409);

  // Create unused wallet and delete it cleanly
  const createRes = await apiJson(srv.port, 'POST', '/api/wallets', {
    name: 'محفظة مؤقتة',
    type: 'ewallet',
    initialBalance: 500,
    color: '#38BDF8'
  });
  assert.equal(createRes.status, 201);
  const tempId = createRes.json.wallet.id;

  const delTemp = await apiJson(srv.port, 'DELETE', `/api/wallets/${tempId}`);
  assert.equal(delTemp.status, 200);

  // Reset to empty (leaves 1 default wallet) -> cannot delete the last wallet
  await apiJson(srv.port, 'POST', '/api/reset', { mode: 'empty' });
  const emptyState = (await apiJson(srv.port, 'GET', '/api/state')).json;
  assert.equal(emptyState.wallets.length, 1);

  const delLast = await apiJson(srv.port, 'DELETE', `/api/wallets/${emptyState.wallets[0].id}`);
  assert.equal(delLast.status, 409);
});

test('5. Budget thresholds (ok/warning/exceeded), upsert, and safeToSpendDaily', async (t) => {
  const { dir, dataFile, publicDir } = makeTempEnv();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const srv = await startTestServer(dataFile, publicDir);
  t.after(() => new Promise((resolve) => srv.server.close(resolve)));

  const stateRes = await apiJson(srv.port, 'GET', '/api/state');
  const budgets = stateRes.json.budgets;
  const statuses = new Set(budgets.map((b) => b.status));
  assert.equal(statuses.has('ok'), true);
  assert.equal(statuses.has('warning'), true);
  assert.equal(statuses.has('exceeded'), true);

  // Upsert existing category -> 200
  const upsertExisting = await apiJson(srv.port, 'POST', '/api/budgets', {
    category: 'food',
    limit: 5000
  });
  assert.equal(upsertExisting.status, 200);
  assert.equal(upsertExisting.json.updated, true);

  // Create new category budget -> 201
  const createNew = await apiJson(srv.port, 'POST', '/api/budgets', {
    category: 'health',
    limit: 1200
  });
  assert.equal(createNew.status, 201);
  assert.equal(createNew.json.updated, false);

  // Update monthly cap and verify safeToSpendDaily
  const patchRes = await apiJson(srv.port, 'PATCH', '/api/settings', { monthlyBudgetCap: 20000 });
  assert.equal(patchRes.status, 200);

  const updated = (await apiJson(srv.port, 'GET', '/api/state')).json;
  assert.equal(updated.kpis.effectiveMonthlyCap, 20000);
  const expectedSafe = Math.max(
    0,
    Math.round(((20000 - updated.kpis.monthExpense) / updated.kpis.remainingDaysInMonth) * 100) / 100
  );
  assert.equal(updated.kpis.safeToSpendDaily, expectedSafe);
});

test('6. Goal deposit atomicity (goal savedAmount + linked savings transaction + wallet balance)', async (t) => {
  const { dir, dataFile, publicDir } = makeTempEnv();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const srv = await startTestServer(dataFile, publicDir);
  t.after(() => new Promise((resolve) => srv.server.close(resolve)));

  const before = (await apiJson(srv.port, 'GET', '/api/state')).json;
  const goalBefore = before.goals.find((g) => g.id === 'g_emergency');
  const walletBefore = before.wallets.find((w) => w.id === 'w_instapay');

  const depositRes = await apiJson(srv.port, 'POST', '/api/goals/g_emergency/deposit', {
    amount: 1500,
    walletId: 'w_instapay'
  });
  assert.equal(depositRes.status, 201);
  assert.equal(depositRes.json.goal.savedAmount, goalBefore.savedAmount + 1500);
  assert.equal(depositRes.json.transaction.category, 'savings');
  assert.equal(depositRes.json.transaction.type, 'expense');

  const after = (await apiJson(srv.port, 'GET', '/api/state')).json;
  const walletAfter = after.wallets.find((w) => w.id === 'w_instapay');
  assert.equal(walletAfter.balance, walletBefore.balance - 1500);
});

test('7. Commitment one-click pay & duplicate 409 guard', async (t) => {
  const { dir, dataFile, publicDir } = makeTempEnv();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const srv = await startTestServer(dataFile, publicDir);
  t.after(() => new Promise((resolve) => srv.server.close(resolve)));

  const currentYm = getCurrentMonth();
  const before = (await apiJson(srv.port, 'GET', '/api/state')).json;
  const unpaid = before.commitments.find((c) => !c.isPaidThisMonth);
  assert.ok(unpaid);
  const walletBefore = before.wallets.find((w) => w.id === unpaid.walletId).balance;

  const payRes = await apiJson(srv.port, 'POST', `/api/commitments/${unpaid.id}/pay`, {
    month: currentYm
  });
  assert.equal(payRes.status, 200);
  assert.equal(payRes.json.commitment.lastPaidMonth, currentYm);
  assert.equal(payRes.json.transaction.amount, unpaid.amount);

  const after = (await apiJson(srv.port, 'GET', '/api/state')).json;
  const walletAfter = after.wallets.find((w) => w.id === unpaid.walletId).balance;
  assert.equal(walletAfter, walletBefore - unpaid.amount);

  // Duplicate pay for same month -> 409
  const dupRes = await apiJson(srv.port, 'POST', `/api/commitments/${unpaid.id}/pay`, {
    month: currentYm
  });
  assert.equal(dupRes.status, 409);
});

test('8. Backup export/import and prototype-pollution rejection (400)', async (t) => {
  const { dir, dataFile, publicDir } = makeTempEnv();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const srv = await startTestServer(dataFile, publicDir);
  t.after(() => new Promise((resolve) => srv.server.close(resolve)));

  const exportRes = await rawRequest(srv.port, 'GET', '/api/backup/export');
  assert.equal(exportRes.status, 200);
  const backupData = JSON.parse(exportRes.text);
  assert.equal(backupData.wallets.length, 4);

  // Prototype pollution attempt via raw JSON payload
  const pollutedRaw = '{"__proto__":{"polluted":"yes"},"wallets":[],"transactions":[],"budgets":[],"goals":[],"commitments":[]}';
  const badProto = await rawRequest(srv.port, 'POST', '/api/backup/import', pollutedRaw);
  assert.equal(badProto.status, 400);
  assert.equal(({}).polluted, undefined);

  // Invalid backup structure without mutating existing data
  const badShape = await apiJson(srv.port, 'POST', '/api/backup/import', { wallets: [] });
  assert.equal(badShape.status, 400);

  const stillIntact = (await apiJson(srv.port, 'GET', '/api/state')).json;
  assert.equal(stillIntact.wallets.length, 4);

  // Mutate state to empty, then import valid backup to verify full restore
  await apiJson(srv.port, 'POST', '/api/reset', { mode: 'empty' });
  const emptyCheck = (await apiJson(srv.port, 'GET', '/api/state')).json;
  assert.equal(emptyCheck.transactions.length, 0);

  const restoreRes = await apiJson(srv.port, 'POST', '/api/backup/import', backupData);
  assert.equal(restoreRes.status, 200);

  const restored = (await apiJson(srv.port, 'GET', '/api/state')).json;
  assert.equal(restored.wallets.length, 4);
  assert.equal(restored.transactions.length, backupData.transactions.length);
});

test('9. Reset empty and demo modes', async (t) => {
  const { dir, dataFile, publicDir } = makeTempEnv();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const srv = await startTestServer(dataFile, publicDir);
  t.after(() => new Promise((resolve) => srv.server.close(resolve)));

  const emptyRes = await apiJson(srv.port, 'POST', '/api/reset', { mode: 'empty' });
  assert.equal(emptyRes.status, 200);

  const emptyState = (await apiJson(srv.port, 'GET', '/api/state')).json;
  assert.equal(emptyState.transactions.length, 0);
  assert.equal(emptyState.budgets.length, 0);
  assert.equal(emptyState.goals.length, 0);
  assert.equal(emptyState.commitments.length, 0);
  assert.equal(emptyState.kpis.totalBalance, 0);

  const demoRes = await apiJson(srv.port, 'POST', '/api/reset', { mode: 'demo' });
  assert.equal(demoRes.status, 200);

  const demoState = (await apiJson(srv.port, 'GET', '/api/state')).json;
  assert.equal(demoState.wallets.length, 4);
  assert.ok(demoState.transactions.length >= 20);
  assert.equal(demoState.budgets.length, 5);
});

test('10. Static serving, security headers, and path traversal rejection', async (t) => {
  const { dir, dataFile, publicDir } = makeTempEnv();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const srv = await startTestServer(dataFile, publicDir);
  t.after(() => new Promise((resolve) => srv.server.close(resolve)));

  const rootRes = await rawRequest(srv.port, 'GET', '/');
  assert.equal(rootRes.status, 200);
  assert.equal(rootRes.headers['x-content-type-options'], 'nosniff');
  assert.equal(rootRes.headers['x-frame-options'], 'DENY');
  assert.equal(rootRes.headers['referrer-policy'], 'no-referrer');
  assert.ok(rootRes.text.includes('مصروفي'));

  const traversalPaths = [
    '/../server.js',
    '/../data/finance.json',
    '/%2e%2e/server.js',
    '/..%5cserver.js'
  ];

  for (const p of traversalPaths) {
    const res = await rawRequest(srv.port, 'GET', p);
    assert.ok(res.status === 403 || res.status === 404, `Expected 403/404 for ${p}, got ${res.status}`);
    assert.equal(res.text.includes('createServer'), false);
  }
});


test('11. PWA static assets (/manifest.json, /sw.js, /cloud.js, icons) return 200 with valid Content-Types and non-empty payloads', async (t) => {
  const { dir, dataFile, publicDir } = makeTempEnv();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const srv = await startTestServer(dataFile, publicDir);
  t.after(() => new Promise((resolve) => srv.server.close(resolve)));

  const assetChecks = [
    { path: '/manifest.json', typePart: 'application/json', minBytes: 200 },
    { path: '/sw.js', typePart: 'application/javascript', minBytes: 300 },
    { path: '/cloud.js', typePart: 'application/javascript', minBytes: 5000 },
    { path: '/icons/icon.svg', typePart: 'image/svg+xml', minBytes: 200 },
    { path: '/icons/icon-192.png', typePart: 'image/png', minBytes: 250, binaryPng: true },
    { path: '/icons/icon-512.png', typePart: 'image/png', minBytes: 500, binaryPng: true }
  ];

  for (const check of assetChecks) {
    const res = await new Promise((resolve, reject) => {
      http.get(`http://127.0.0.1:${srv.port}${check.path}`, (r) => {
        const chunks = [];
        r.on('data', (c) => chunks.push(c));
        r.on('end', () => resolve({
          status: r.statusCode,
          headers: r.headers,
          buf: Buffer.concat(chunks)
        }));
      }).on('error', reject);
    });

    assert.equal(res.status, 200, `Expected 200 for ${check.path}`);
    assert.ok(
      (res.headers['content-type'] || '').includes(check.typePart),
      `Expected Content-Type containing ${check.typePart} for ${check.path}, got ${res.headers['content-type']}`
    );
    assert.ok(res.buf.length >= check.minBytes, `Expected >= ${check.minBytes} bytes for ${check.path}, got ${res.buf.length}`);

    if (check.path === '/sw.js') {
      assert.equal(res.headers['service-worker-allowed'], '/');
      assert.equal(res.headers['cache-control'], 'no-cache');
    }

    if (check.path === '/manifest.json') {
      const manifest = JSON.parse(res.buf.toString('utf8'));
      assert.equal(manifest.short_name, 'مصروفي');
      assert.equal(manifest.dir, 'rtl');
      assert.equal(manifest.lang, 'ar');
      assert.equal(manifest.display, 'standalone');
    }

    if (check.binaryPng) {
      const pngSig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
      assert.equal(res.buf.subarray(0, 8).equals(pngSig), true, `${check.path} must have valid PNG signature`);
    }
  }
});

test('12. MasroufyCloud Supabase Auth header contract & Cloud Vault mutation parity', async () => {
  const MasroufyCloud = require('../public/cloud.js');
  const { buildAnalyticsState } = require('../lib/analytics');

  const recordedCalls = [];
  let cloudVaultRow = null;

  const mockJwt = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.mock_user_jwt_token';
  const mockUserId = '11111111-2222-3333-4444-555555555555';

  async function mockFetch(url, options = {}) {
    const headers = options.headers || {};
    const bodyObj = options.body ? JSON.parse(options.body) : null;
    recordedCalls.push({ url, method: options.method || 'GET', headers, bodyObj });

    // Local health check simulation (standalone static mode -> 404)
    if (url === '/api/health') {
      return {
        ok: false,
        status: 404,
        headers: { get: () => 'text/plain' },
        text: async () => 'Not Found'
      };
    }

    // Supabase signIn token endpoint
    if (url.includes('/auth/v1/token?grant_type=password')) {
      // CRITICAL ASSERTION: Never send Authorization: Bearer sb_publishable_...
      assert.ok(headers.apikey && headers.apikey.startsWith('sb_publishable_'), 'apikey header must be sent');
      assert.equal(headers.Authorization, undefined, 'Unauthenticated Auth calls MUST NOT send Authorization header');
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        text: async () => JSON.stringify({
          access_token: mockJwt,
          refresh_token: 'mock_refresh_token',
          expires_in: 3600,
          user: { id: mockUserId, email: bodyObj.email }
        })
      };
    }

    // Supabase pullCloudVault
    if (url.includes('/rest/v1/user_vaults') && (options.method === 'GET' || !options.method)) {
      assert.ok(headers.apikey && headers.apikey.startsWith('sb_publishable_'));
      assert.equal(headers.Authorization, `Bearer ${mockJwt}`, 'Authenticated REST GET must send Bearer <jwt>');
      const rows = cloudVaultRow ? [cloudVaultRow] : [];
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: async () => rows,
        text: async () => JSON.stringify(rows)
      };
    }

    // Supabase pushCloudVault
    if (url.includes('/rest/v1/user_vaults?on_conflict=user_id') && options.method === 'POST') {
      assert.ok(headers.apikey && headers.apikey.startsWith('sb_publishable_'));
      assert.equal(headers.Authorization, `Bearer ${mockJwt}`, 'Authenticated REST POST must send Bearer <jwt>');
      assert.equal(bodyObj.user_id, mockUserId);
      assert.equal(bodyObj.schema_version, 1);
      cloudVaultRow = {
        vault_data: bodyObj.vault_data,
        revision: (cloudVaultRow ? cloudVaultRow.revision + 1 : 1),
        updated_at: new Date().toISOString()
      };
      return {
        ok: true,
        status: 201,
        headers: { get: () => 'application/json' },
        json: async () => [cloudVaultRow],
        text: async () => JSON.stringify([cloudVaultRow])
      };
    }

    // Supabase logout
    if (url.includes('/auth/v1/logout')) {
      assert.equal(headers.Authorization, `Bearer ${mockJwt}`);
      return {
        ok: true,
        status: 204,
        headers: { get: () => '' },
        text: async () => ''
      };
    }

    throw new Error(`Unexpected mocked fetch URL: ${url}`);
  }

  const client = MasroufyCloud.createCloudClient({
    fetch: mockFetch,
    storage: MasroufyCloud.createMemoryStorage()
  });

  await client.init();
  assert.equal(client.canIntercept(), true, 'Standalone mode intercepts when /api/health is absent');

  // Sign in as brand-new user -> should start completely from scratch (empty vault, 1 default wallet)!
  const signInRes = await client.signIn('alfy@devaa.eg', 'secret123');
  assert.equal(signInRes.session.user.email, 'alfy@devaa.eg');
  assert.ok(cloudVaultRow && Array.isArray(cloudVaultRow.vault_data.wallets), 'Initial vault created in Supabase');
  assert.equal(cloudVaultRow.vault_data.wallets.length, 1);
  assert.equal(cloudVaultRow.vault_data.transactions.length, 0);
  assert.equal(cloudVaultRow.vault_data.goals.length, 0);
  assert.equal(cloudVaultRow.vault_data.commitments.length, 0);

  const currentYm = getCurrentMonth();
  const validDate = `${currentYm}-01`;

  // Create user's own wallet, goal, commitment, and transaction from scratch
  await client.request('/api/wallets', {
    method: 'POST',
    body: { name: 'انستاباي', type: 'bank', initialBalance: 5000, color: '#2D6A4F' }
  });
  const stateWithWallet = await client.request('/api/state');
  const instapayWallet = stateWithWallet.wallets.find((w) => w.name === 'انستاباي');
  assert.ok(instapayWallet, 'User-created wallet exists');

  const goalCreated = await client.request('/api/goals', {
    method: 'POST',
    body: { name: 'صندوق الطوارئ', targetAmount: 10000, savedAmount: 0, deadline: `${currentYm}-28` }
  });

  const commitCreated = await client.request('/api/commitments', {
    method: 'POST',
    body: { title: 'اشتراك النت', kind: 'bill', amount: 400, category: 'bills', walletId: instapayWallet.id, dueDay: 10 }
  });

  const goalBefore = goalCreated.goal.savedAmount;

  // 1) POST /api/transactions
  const txRes = await client.request('/api/transactions', {
    method: 'POST',
    body: {
      type: 'expense',
      amount: 350,
      category: 'food',
      walletId: 'w_cash',
      date: validDate,
      title: 'غداء عمل سحابي'
    }
  });
  assert.equal(txRes.transaction.amount, 350);

  // 2) POST /api/goals/:id/deposit
  const depRes = await client.request(`/api/goals/${goalCreated.goal.id}/deposit`, {
    method: 'POST',
    body: {
      amount: 1000,
      walletId: instapayWallet.id,
      date: validDate
    }
  });
  assert.equal(depRes.goal.savedAmount, goalBefore + 1000);

  // 3) POST /api/commitments/:id/pay
  const payRes = await client.request(`/api/commitments/${commitCreated.commitment.id}/pay`, {
    method: 'POST',
    body: { month: currentYm }
  });
  assert.equal(payRes.commitment.lastPaidMonth, currentYm);

  // Verify cloud vault received every mutation & matches Node lib/analytics.js 100%!
  assert.equal(cloudVaultRow.revision, 7); // 1 initial empty + 3 creates + 3 mutations
  const cloudStateAfter = await client.request('/api/state');
  const nodeAnalyticsParity = buildAnalyticsState(cloudVaultRow.vault_data, currentYm);

  assert.equal(cloudStateAfter.kpis.totalBalance, nodeAnalyticsParity.kpis.totalBalance);
  assert.equal(cloudStateAfter.kpis.monthExpense, nodeAnalyticsParity.kpis.monthExpense);
  assert.equal(cloudStateAfter.wallets.find((w) => w.id === 'w_cash').balance, -350);
  assert.equal(cloudStateAfter.wallets.find((w) => w.id === instapayWallet.id).balance, 5000 - 1000 - 400);

  // Sign out clears session & isolates user data from guest/standalone mode
  await client.signOut();
  assert.equal(client.getStatus().isAuthenticated, false);
  const guestState = await client.request('/api/state');
  assert.equal(guestState.wallets.length, 1);
  assert.equal(guestState.transactions.length, 0);
});

test('13. Multi-currency travel tx, receipt attachment validation, and per-month custom budgets', async (t) => {
  const { dir, dataFile, publicDir } = makeTempEnv();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const srv = await startTestServer(dataFile, publicDir);
  t.after(() => new Promise((resolve) => srv.server.close(resolve)));
  const currentYm = getCurrentMonth();

  // Base currency & per-month custom cap
  const setRes = await apiJson(srv.port, 'PATCH', '/api/settings', {
    currency: 'SAR',
    monthCapUpdate: { month: currentYm, limit: 8000 }
  });
  assert.equal(setRes.status, 200);
  assert.equal(setRes.json.settings.currency, 'SAR');
  assert.equal(setRes.json.settings.monthlyCaps[currentYm], 8000);

  // Per-month custom budget overrides general budget for currentYm
  await apiJson(srv.port, 'POST', '/api/budgets', { category: 'food', limit: 1500 });
  const monthBudgetRes = await apiJson(srv.port, 'POST', '/api/budgets', {
    category: 'food',
    limit: 2200,
    month: currentYm
  });
  assert.equal(monthBudgetRes.status, 201);

  const validReceipt = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/';
  const badReceiptRes = await apiJson(srv.port, 'POST', '/api/transactions', {
    type: 'expense',
    amount: 100,
    category: 'food',
    walletId: 'w_cash',
    date: `${currentYm}-02`,
    receiptImage: 'javascript:alert(1)'
  });
  assert.equal(badReceiptRes.status, 400);

  const fxTxRes = await apiJson(srv.port, 'POST', '/api/transactions', {
    type: 'expense',
    amount: 375,
    currency: 'USD',
    originalAmount: 100,
    exchangeRate: 3.75,
    category: 'food',
    walletId: 'w_cash',
    date: `${currentYm}-02`,
    title: 'فندق سفر',
    receiptImage: validReceipt
  });
  assert.equal(fxTxRes.status, 201);
  assert.equal(fxTxRes.json.transaction.currency, 'USD');
  assert.equal(fxTxRes.json.transaction.receiptImage, validReceipt);

  const stateRes = await apiJson(srv.port, 'GET', `/api/state?month=${currentYm}`);
  assert.equal(stateRes.json.kpis.effectiveMonthlyCap, 8000);
  const foodBudget = stateRes.json.budgets.find((b) => b.category === 'food');
  assert.equal(foodBudget.limit, 2200);
});

test('14. Custom/invented category creation and usage in transactions & budgets', async (t) => {
  const { dir, dataFile, publicDir } = makeTempEnv();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const srv = await startTestServer(dataFile, publicDir);
  t.after(() => new Promise((resolve) => srv.server.close(resolve)));
  const currentYm = getCurrentMonth();

  const patchRes = await apiJson(srv.port, 'PATCH', '/api/settings', {
    addCustomCategory: { label: 'صيانة عربية', type: 'expense', color: '#2D6A4F' }
  });
  assert.equal(patchRes.status, 200);
  const customCat = patchRes.json.settings.customCategories.find((c) => c.label === 'صيانة عربية');
  assert.ok(customCat, 'Custom category was created');

  const txRes = await apiJson(srv.port, 'POST', '/api/transactions', {
    type: 'expense',
    amount: 450,
    category: customCat.id,
    walletId: 'w_cash',
    date: `${currentYm}-03`,
    title: 'تغيير زيت'
  });
  assert.equal(txRes.status, 201);

  const budRes = await apiJson(srv.port, 'POST', '/api/budgets', {
    category: customCat.id,
    limit: 1000
  });
  assert.equal(budRes.status, 201);

  const stateRes = await apiJson(srv.port, 'GET', `/api/state?month=${currentYm}`);
  assert.ok(stateRes.json.categories.some((c) => c.id === customCat.id && c.label === 'صيانة عربية'));
  const createdTx = stateRes.json.transactions.find((t) => t.id === txRes.json.transaction.id);
  assert.ok(createdTx, 'Custom category transaction exists');
  assert.equal(createdTx.categoryLabel, 'صيانة عربية');
});
