const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { diagnosticFactory } = require('../src/rpc-diagnostics.cjs');
test('Preview RPC diagnostics preserve results without recording private bodies or identifiers', async () => {
  const events = [], result = { data: [{ name: 'recraft', authStatus: 'oAuth', tools: { get_user: { secret: 'PRIVATE' } }, account: 'PRIVATE' }] };
  const reader = new EventEmitter();
  const rpc = diagnosticFactory(e => events.push(e), () => ({ reader, start() {}, async call() { return result; } }))();
  rpc.start();
  assert.equal(await rpc.call('mcpServerStatus/list', { serverName: 'recraft', threadId: 'PRIVATE' }), result);
  reader.emit('line', 'PRIVATE'.repeat(300000));
  assert.equal(JSON.stringify(events).includes('PRIVATE'), false);
  assert.ok(events.some(e => e.stage === 'response' && e.toolCount === 1));
  assert.ok(events.some(e => e.stage === 'oversized_response'));
});
test('diagnostic failures cannot affect RPC results and raw error messages are redacted', async () => {
  const events = [], error = new Error('PRIVATE');
  const rpc = diagnosticFactory(e => events.push(e), () => ({ start() {}, async call() { throw error; } }))();
  await assert.rejects(rpc.call('mcpServer/tool/call', { server: 'recraft', secret: 'PRIVATE' }), e => e === error);
  assert.equal(JSON.stringify(events).includes('PRIVATE'), false);
  const ok = diagnosticFactory(() => { throw Error('disk full'); }, () => ({ start() {}, async call() { return 7; } }))();
  assert.equal(await ok.call('initialize', {}), 7);
});
