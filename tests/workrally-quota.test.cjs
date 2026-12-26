'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseWorkRallyDesktop, workrallyQuota } = require('../src/workrally-quota.cjs');
const { CreditCenter } = require('../src/credit-center.cjs');
const { creativeSnapshot } = require('../src/creative-credits.cjs');

test('WorkRally desktop parser reads real balance from ariaBalance, enterprise card, or remaining credits and ignores member quota progress', () => {
  const fromAria = parseWorkRallyDesktop({ status: 'ready', ariaBalance: '8,432.5', labels: [] }, 1700000000000);
  assert.equal(fromAria.provider, 'workrally');
  assert.equal(fromAria.source, 'cli');
  assert.equal(fromAria.identityVerified, false);
  assert.equal(fromAria.pools[0].amount, 8432.5);
  assert.equal(fromAria.pools[0].unit, 'credits');

  const fromCard = parseWorkRallyDesktop({
    status: 'ready',
    labels: ['本期总消费', '1,200', '企业余额', '8,612', '可适用于所有项目消费']
  }, 1700000001000);
  assert.equal(fromCard.pools[0].amount, 8612);
  assert.equal(fromCard.pools[0].label, '企业余额');

  const fromZero = parseWorkRallyDesktop({
    status: 'ready',
    labels: ['账户余额', '0', '可适用于所有项目消费']
  }, 1700000002000);
  assert.equal(fromZero.pools[0].amount, 0);

  const fromRemaining = parseWorkRallyDesktop({
    status: 'ready',
    labels: ['总任务数', '12', '剩余积分', '8,250']
  }, 1700000003000);
  assert.equal(fromRemaining.pools[0].amount, 8250);

  // Member quota progress (e.g. "0 / 10,000") must NOT be misread as real balance.
  assert.throws(() => parseWorkRallyDesktop({
    status: 'ready',
    labels: ['通用积分', '0', '/ 10,000', '积分充值']
  }), /query_failed/);

  assert.throws(() => parseWorkRallyDesktop({ status: 'closed' }), /query_failed/);
  assert.throws(() => parseWorkRallyDesktop({ status: 'usage_hidden' }), /query_failed/);
});

test('CreditCenter retires legacy WorkRally MCP member-quota record and surfaces real desktop balance', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'gauge-wr-home-'));
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gauge-wr-data-'));
  try {
    const localAppData = path.join(home, 'AppData', 'Local');
    fs.mkdirSync(path.join(localAppData, 'Programs', 'WorkRally'), { recursive: true });
    fs.writeFileSync(path.join(localAppData, 'Programs', 'WorkRally', 'WorkRally.exe'), '', 'utf8');

    // Seed legacy MCP 10000 member-quota record to verify automatic retirement on startup.
    const scopeHash = require('../src/catalog.cjs').hash('legacy:corp');
    fs.writeFileSync(path.join(dataDir, 'credit-center.json'), JSON.stringify({
      version: 1,
      records: [{
        id: 'workrally:' + scopeHash,
        provider: 'workrally',
        scope: scopeHash,
        account: 'WorkRally MCP',
        source: 'mcp',
        identityVerified: true,
        fetchedAt: Date.now() - 10000,
        status: 'ready',
        error: null,
        pools: [{ id: 'effective', label: '成员剩余额度', labelEn: 'Member quota remaining', amount: 10000, unit: 'credits' }]
      }]
    }), 'utf8');

    const center = new CreditCenter(dataDir, {
      home,
      env: { LOCALAPPDATA: localAppData },
      platform: 'win32',
      workrallyExecutable: 'fake.exe',
      workrallyReader: async () => ({ status: 'ready', ariaBalance: '8,320', labels: [] })
    });

    // Legacy MCP 10000 record should immediately be retired.
    assert.equal(center.records.find(r => r.source === 'mcp').status, 'account_changed');

    center.rescan();
    await center.query('workrally', { manual: true });
    const snap = creativeSnapshot(center.state(), Date.now());
    const row = snap.rows.find(r => r.id === 'workrally');
    assert.ok(row);
    assert.equal(row.status, 'available');
    assert.equal(row.amount, 8320);
    assert.equal(row.source, 'cli');

    const direct = await workrallyQuota({
      platform: 'win32',
      workrallyReader: async () => ({ status: 'ready', labels: ['企业余额', '8,510', '可适用于所有项目消费'] })
    });
    assert.equal(direct[0].pools[0].amount, 8510);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
