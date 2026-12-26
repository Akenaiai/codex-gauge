const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { findCli } = require('../src/cli.cjs');

test('GUI discovery prefers the installed native CLI to an adjacent Node launcher', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gauge-cli-native-'));
  const bin = path.join(root, 'bin'), shim = path.join(bin, 'codex');
  const native = path.join(root, 'lib/node_modules/@openai/codex/node_modules/@openai/codex-darwin-arm64/vendor/aarch64-apple-darwin/bin/codex');
  fs.mkdirSync(bin); fs.writeFileSync(shim, '#!/usr/bin/env node\n');
  fs.mkdirSync(path.dirname(native), { recursive: true }); fs.writeFileSync(native, 'native-fixture');
  t.after(() => {
    fs.unlinkSync(shim); fs.unlinkSync(native); fs.rmdirSync(bin);
    let directory = path.dirname(native);
    while (directory !== root) { fs.rmdirSync(directory); directory = path.dirname(directory); }
    fs.rmdirSync(root);
  });
  assert.equal(findCli({ PATH: bin }, 'darwin', 'arm64'), native);
  assert.equal(findCli({ PATH: bin, CODEX_GAUGE_CLI: shim }, 'darwin', 'arm64'), shim);
  fs.renameSync(native, native + '.saved');
  try { assert.equal(findCli({ PATH: bin }, 'darwin', 'arm64'), shim); }
  finally { fs.renameSync(native + '.saved', native); }
});

test('a separate Mac profile with empty PATH cannot inherit a system installation', t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'gauge-isolated-cli-'));
  t.after(() => fs.rmdirSync(home));
  assert.throws(() => findCli({ PATH: '' }, 'darwin', 'arm64', home), /cli_missing/);
});

test('Mac live CLI discovery prefers the desktop binary and honors explicit overrides', {skip: process.platform !== 'darwin'}, t => {
  const paths = ['ChatGPT','Codex'].map(n => '/Applications/' + n + '.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex');
  const embedded = paths.find(p => {try { fs.accessSync(p, fs.constants.X_OK); return fs.statSync(p).isFile(); } catch {return false;}});
  if (embedded && !process.env.CODEX_GAUGE_CLI) assert.equal(findCli(), embedded);
  assert.equal(findCli({CODEX_GAUGE_CLI:process.execPath}, 'darwin'), process.execPath);
  assert.throws(() => findCli({CODEX_GAUGE_CLI:'/intentionally-missing-override'}, 'darwin'), /cli_missing/);
});
