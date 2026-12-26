'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { readOnlyMcp } = require('../src/codex-mcp-credit.cjs');

function fixture(t, state, response = { structuredContent: { credits: 7 } }) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'gauge-mcp-compat-'));
  fs.mkdirSync(path.join(home, '.codex'));
  const config = path.join(home, '.codex/config.toml');
  fs.writeFileSync(config, '[mcp_servers.recraft]\nurl="https://mcp.recraft.ai/mcp"\n');
  t.after(() => { fs.unlinkSync(config); fs.rmdirSync(path.dirname(config)); fs.rmdirSync(home); });
  const calls = []; let stopped = false;
  const rpc = {
    start() {}, notify() {}, stop() { stopped = true; },
    async call(method, args) {
      calls.push({ method, args });
      if (method === 'initialize') return {};
      if (method === 'thread/start') { assert.equal(args.ephemeral, true); return { thread: { id: 'fixture' } }; }
      if (method === 'mcpServerStatus/list') return { data: [{ name: 'recraft', ...state }] };
      if (method === 'mcpServer/tool/call') { assert.equal(args.tool, 'get_user'); assert.deepEqual(args.arguments, {}); return response; }
      throw new Error('unexpected_method');
    }
  };
  return { calls, options: { home, rpcFactory: () => rpc }, stopped: () => stopped };
}

for (const runtime of [undefined, 'connected']) test(`read-only tools work with runtimeStatus ${runtime}`, async t => {
  const f = fixture(t, { authStatus: 'oAuth', tools: { get_user: {} }, ...(runtime ? { runtimeStatus: runtime } : {}) });
  const result = await readOnlyMcp('recraft', ['get_user'], call => call('get_user'), f.options);
  assert.equal(result.credits, 7);
  assert.equal(f.calls.filter(c => c.method === 'mcpServer/tool/call').length, 1);
  assert.equal(f.calls.some(c => c.method === 'turn/start'), false);
  assert.equal(f.stopped(), true);
});

for (const runtime of ['authenticationRequired', 'disabled', 'failed', 'cancelled']) test(`cached tools cannot override ${runtime}`, async t => {
  const f = fixture(t, { runtimeStatus: runtime, authStatus: 'oAuth', tools: { get_user: {} } });
  await assert.rejects(readOnlyMcp('recraft', ['get_user'], call => call('get_user'), f.options), /login_required|query_failed/);
  assert.equal(f.calls.some(c => c.method === 'mcpServer/tool/call'), false);
  assert.equal(f.stopped(), true);
});

test('notLoggedIn with cached inventory still requires login', async t => {
  const f = fixture(t, { authStatus: 'notLoggedIn', tools: { get_user: {} } });
  await assert.rejects(readOnlyMcp('recraft', ['get_user'], call => call('get_user'), f.options), /login_required/);
  assert.equal(f.calls.some(c => c.method === 'mcpServer/tool/call'), false);
});

test('fallback does not allow generation or hide server errors', async t => {
  const f = fixture(t, { authStatus: 'oAuth', tools: { get_user: {}, generate_image: {} } });
  await assert.rejects(readOnlyMcp('recraft', ['get_user'], call => call('generate_image'), f.options), /query_failed/);
  assert.equal(f.calls.some(c => c.method === 'mcpServer/tool/call'), false);
  const e = fixture(t, { authStatus: 'oAuth', tools: { get_user: {} } }, { isError: true, content: [] });
  await assert.rejects(readOnlyMcp('recraft', ['get_user'], call => call('get_user'), e.options), /query_failed/);
  assert.equal(e.stopped(), true);
});

for (const error of ['timeout', 'rpc_failed']) test(`a transient read ${error} is retried only once`, async t => {
  const f = fixture(t, { authStatus: 'oAuth', tools: { get_user: {} } });
  const rpc = f.options.rpcFactory(), original = rpc.call.bind(rpc); let reads = 0;
  rpc.call = (method, args) => {
    if (method === 'mcpServer/tool/call' && ++reads === 1) return Promise.reject(new Error(error));
    return original(method, args);
  };
  assert.equal((await readOnlyMcp('recraft', ['get_user'], call => call('get_user'), f.options)).credits, 7);
  assert.equal(reads, 2); assert.equal(f.stopped(), true);
});
test('repeated transport failure stops after two reads and preserves failure', async t => {
  const f = fixture(t, { authStatus: 'oAuth', tools: { get_user: {} } });
  const rpc = f.options.rpcFactory(), original = rpc.call.bind(rpc); let reads = 0;
  rpc.call = (method, args) => {
    if (method === 'mcpServer/tool/call') { reads++; return Promise.reject(new Error('timeout')); }
    return original(method, args);
  };
  await assert.rejects(readOnlyMcp('recraft', ['get_user'], call => call('get_user'), f.options), /timeout/);
  assert.equal(reads, 2); assert.equal(f.stopped(), true);
});

for(const permanent of [false,true]) test(`empty authenticated inventory reconnect is bounded (permanent=${permanent})`, async t=>{
  const f=fixture(t,{authStatus:'oAuth',tools:{get_user:{}}});
  let started=0,stopped=0,contexts=0;
  const rpcFactory=()=>{
    const rpc=f.options.rpcFactory(),original=rpc.call.bind(rpc),ordinal=++contexts;
    return {start(){started++;},notify(){},stop(){stopped++;},call(method,args){
      if(method==='mcpServerStatus/list'&&(permanent||ordinal===1)){
        const error=new Error('query_failed');error.emptyInventory=true;error.connectionState={auth:'oAuth',runtime:'unknown'};throw error;
      }
      return original(method,args);
    }};
  };
  const work=readOnlyMcp('recraft',['get_user'],call=>call('get_user'),{...f.options,rpcFactory,reconnectEmptyInventory:true});
  if(permanent)await assert.rejects(work,/query_failed/);else assert.equal((await work).credits,7);
  assert.equal(contexts,2);assert.equal(started,2);assert.equal(stopped,2);
});
test('reconnect option does not retry known authentication failure',async t=>{
  const f=fixture(t,{authStatus:'notLoggedIn',tools:{}});let contexts=0;
  await assert.rejects(readOnlyMcp('recraft',['get_user'],call=>call('get_user'),{...f.options,reconnectEmptyInventory:true,rpcFactory:()=>{contexts++;return f.options.rpcFactory();}}),/login_required/);
  assert.equal(contexts,1);
});
