'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const exec = promisify(execFile);
const NUMBER_RE = /^([0-9]+(?:,[0-9]{3})*(?:\.[0-9]+)?)$/;

function parseNumber(text) {
  const trimmed = String(text || '').trim();
  const m = NUMBER_RE.exec(trimmed);
  if (!m) return NaN;
  const n = Number(m[1].replace(/,/g, ''));
  return Number.isFinite(n) && n >= 0 && n <= 1e12 ? n : NaN;
}

function nativeHelperPath() {
  const candidates = [];
  if (/(?:^|[/\\])app\.asar(?:[/\\]|$)/.test(__dirname) && process.resourcesPath) {
    candidates.push(path.join(process.resourcesPath, 'native', 'WorkRallyUsage.exe'));
  }
  candidates.push(path.join(__dirname, '..', 'native', 'bin', 'WorkRallyUsage.exe'));
  return candidates.find(p => fs.existsSync(p)) || null;
}

function isWorkRallyInstalled({ home = os.homedir(), env = process.env, platform = process.platform } = {}) {
  if (platform !== 'win32') return false;
  const localAppData = env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
  return fs.existsSync(path.join(localAppData, 'Programs', 'WorkRally', 'WorkRally.exe')) ||
    fs.existsSync(path.join(home, '.workrally', 'config.json'));
}

function hasWorkRallyDesktop(options = {}) {
  const platform = options.platform || process.platform;
  if (platform !== 'win32') return false;
  const helper = options.workrallyExecutable || nativeHelperPath();
  return !!helper && isWorkRallyInstalled(options);
}

function parseWorkRallyDesktop(input, now = Date.now()) {
  if (!input || typeof input !== 'object') throw new Error('invalid_response');
  if (['closed', 'usage_hidden', 'unavailable'].includes(input.status)) {
    throw new Error('query_failed');
  }
  if (input.status !== 'ready') throw new Error('invalid_response');

  let amount = NaN;
  let label = '账户积分余额';
  let labelEn = 'Account credit balance';

  // Priority 1: Direct aria-label="积分余额 <amount>" from WorkRally's credits module.
  if (typeof input.ariaBalance === 'string') {
    amount = parseNumber(input.ariaBalance);
  }

  const fields = Array.isArray(input.labels) ? input.labels.map(s => typeof s === 'string' ? s.trim() : '') : [];

  // Priority 2: Consumption overview card ("企业余额" / "账户余额" near "可适用于所有项目消费").
  if (!Number.isFinite(amount)) {
    for (let i = 0; i < fields.length; i++) {
      if (fields[i] !== '企业余额' && fields[i] !== '账户余额') continue;
      const windowSlice = fields.slice(i + 1, i + 5);
      const hasDesc = windowSlice.some(t => t.includes('可适用于所有项目消费'));
      if (!hasDesc) continue;
      const numField = windowSlice.find(t => Number.isFinite(parseNumber(t)));
      if (numField !== undefined) {
        amount = parseNumber(numField);
        label = fields[i];
        labelEn = fields[i] === '企业余额' ? 'Enterprise balance' : 'Account balance';
        break;
      }
    }
  }

  // Priority 3: "剩余积分" followed immediately by a numeric credit value (not a "/ quota" progress row).
  if (!Number.isFinite(amount)) {
    for (let i = 0; i < fields.length - 1; i++) {
      if (fields[i] !== '剩余积分') continue;
      const next = fields[i + 1];
      const after = fields[i + 2] || '';
      if (after.startsWith('/')) continue;
      const parsed = parseNumber(next);
      if (Number.isFinite(parsed)) {
        amount = parsed;
        label = '剩余积分';
        labelEn = 'Remaining credits';
        break;
      }
    }
  }

  if (!Number.isFinite(amount)) throw new Error('query_failed');

  return {
    provider: 'workrally',
    scope: 'desktop:workrally',
    identityVerified: false,
    account: 'WorkRally 客户端',
    source: 'cli',
    fetchedAt: now,
    pools: [{
      id: 'effective',
      label,
      labelEn,
      amount,
      unit: 'credits'
    }]
  };
}

async function workrallyQuota(options = {}) {
  const platform = options.platform || process.platform;
  if (platform !== 'win32') throw new Error('cli_missing');
  const now = typeof options.now === 'function' ? options.now : Date.now;
  let raw;
  if (typeof options.workrallyReader === 'function') {
    raw = await options.workrallyReader();
  } else {
    const exe = options.workrallyExecutable || nativeHelperPath();
    if (!exe) throw new Error('cli_missing');
    try {
      const { stdout } = await exec(exe, [], { windowsHide: true, timeout: 6000, maxBuffer: 131072, encoding: 'utf8' });
      raw = JSON.parse(stdout);
    } catch {
      throw new Error('query_failed');
    }
  }
  return [parseWorkRallyDesktop(raw, now())];
}

module.exports = {
  nativeHelperPath,
  isWorkRallyInstalled,
  hasWorkRallyDesktop,
  parseWorkRallyDesktop,
  workrallyQuota
};
