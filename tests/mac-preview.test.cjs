'use strict';
const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const build = require('../scripts/mac-preview.build.cjs');

test('Mac preview uses separate application and profile identities on a normal launch', () => {
  const prelude = fs.readFileSync(path.join(__dirname, '../src/main.cjs'), 'utf8').split('const openNotificationPanel =')[0];
  for (const preview of [false, true]) {
    const paths = {}, calls = [];
    const app = { isPackaged: true, setName: name => calls.push(['name', name]), setAppUserModelId: id => calls.push(['id', id]),
      getPath: name => { assert.equal(name, 'appData'); return '/fixture/Application Support'; }, setPath: (key, value) => { paths[key] = value; } };
    vm.runInNewContext(prelude, { __dirname, process: { platform: 'darwin', argv: [] }, require: name => {
      if (name === 'electron') return { app };
      if (name === '../package.json') return { gaugePreview: preview };
      if (name === 'node:path') return path.posix;
      if (name.startsWith('node:')) return require(name);
      return {};
    } });
    assert.deepEqual(calls, [['name', preview ? 'Codex Gauge 049' : 'Codex Gauge'], ['id', preview ? build.appId : 'com.aken.codexgauge']]);
    assert.deepEqual(paths, preview ? { userData: '/fixture/Application Support/Codex Gauge 049', sessionData: '/fixture/Application Support/Codex Gauge 049' } : {});
  }
  assert.equal(build.extraMetadata.gaugePreview, true);
  assert.equal(build.extraMetadata.gaugeRpcDiagnostics, false);
  assert.equal(build.productName, 'Codex Gauge 049');
  assert.equal(build.appId, 'com.aken.codexgauge.preview049');
  assert.equal(build.mac.identity, '-');
  assert.equal(build.publish, null);
});
