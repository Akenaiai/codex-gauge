'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const subscriptions=require('../src/subscription-cli.cjs');
const {CreditCenter}=require('../src/credit-center.cjs');
const {cleanRecord}=require('../src/credit-model.cjs');
const {codingQueryTargets,codingRows}=require('../src/coding-quotas.cjs');
const {creativeQueryTargets}=require('../src/creative-credits.cjs');
const adapters=require('../src/credit-adapters.cjs');
const reset=Date.now()+3600000;
const usage={quota:{usages:{limit5h:{usedRatio:1,resetAt:new Date(reset).toISOString()},monthTotal:{usedRatio:0},monthCode:{usedRatio:.175},unrecognized:{usedRatio:0}}}};
const general={model_name:'general',current_interval_status:1,current_interval_remaining_percent:12,start_time:reset-18000000,end_time:reset,current_weekly_status:3,current_weekly_remaining_percent:100};
const video={model_name:'video',current_interval_status:3,current_interval_total_count:0,current_weekly_status:3,current_weekly_total_count:0,current_weekly_remaining_percent:100};
const quota=(...model_remains)=>({base_resp:{status_code:0},model_remains});
function fixture(t){
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'gauge-cli-'));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const options={home,env:{PATH:''},platform:'win32'};
  const write=(name,value='')=>{const file=path.join(home,name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,value);};
  write('.kimi-code/bin/kimi.exe');write('.kimi-code/config.toml');
  write('.mmx-cli/node_modules/mmx-cli/package.json','{"name":"mmx-cli"}');
  write('.mmx-cli/node_modules/mmx-cli/dist/mmx.mjs');write('.mmx/config.json','{}');
  const create=()=>new CreditCenter(path.join(home,'state'),options);
  return {create,home,options,write};
}
test('Kimi Code reads 5h and both monthly windows through the actual storage validator',()=>{
  const r=cleanRecord(subscriptions.kimiReading(usage,'sample-private-user','sample-private-user'));
  assert.deepEqual(r.pools.map(p=>[p.id,p.amount]),[['limit5h',0],['monthcode',82.5],['monthtotal',100]]);
  assert.equal(r.pools[0].resetsAt,reset);assert.equal(r.pools[1].resetsAt,null);
  assert.equal(JSON.stringify(r).includes('sample-private-user'),false);
  assert.throws(()=>subscriptions.kimiReading(usage,'one','two'),/account_changed/);
  assert.throws(()=>subscriptions.kimiReading(usage,null,null),/login_required/);
  for(const usedRatio of [null,-.1,1.1,'0'])assert.throws(()=>subscriptions.kimiReading({quota:{usages:{limit5h:{usedRatio}}}},'one','one'),/invalid_response/);
});
test('mmx excludes inactive windows and does not promote a video placeholder to a spendable balance',()=>{
  const r=cleanRecord(subscriptions.mmxReading(quota(general,video)));
  assert.equal(r.identityVerified,false);assert.equal(r.pools[0].resetsAt,reset);
  assert.deepEqual(r.pools.map(p=>[p.id,p.amount]),[['current_interval',12],['video',null]]);
  assert.equal(r.pools[1].entitlement,'not_in_plan');
  const partial=subscriptions.mmxReading(quota({...general,current_interval_status:3,current_weekly_status:1,current_weekly_remaining_percent:43,weekly_end_time:reset},{...video,current_interval_status:2}));
  assert.deepEqual(partial.pools.map(p=>[p.id,p.amount]),[['current_weekly',43],['video',0]]);
  assert.equal(partial.pools[0].resetsAt,reset);
  assert.throws(()=>subscriptions.mmxReading(quota(general,general)),/invalid_response/);
  assert.throws(()=>subscriptions.mmxReading(quota({...general,current_interval_remaining_percent:101})),/invalid_response/);
});
test('fresh installation automatically follows both official clients, respects hides and never calls Relay on errors or restart',async t=>{
  const f=fixture(t),c=f.create();let offline=false;
  const relay=t.mock.method(adapters,'relay',async()=>[]);
  t.mock.method(subscriptions,'read',async id=>{
    if(offline)throw Error('login_required');
    return [id==='kimi'?subscriptions.kimiReading(usage,'one','one'):subscriptions.mmxReading(quota(general,{...video,current_interval_status:1,current_interval_remaining_percent:51}))];
  });
  c.rescan();await c.refresh();
  const s=c.state();
  assert.deepEqual(s.tools.map(t=>t.access.query.route),['subscription_cli','subscription_cli']);
  assert.ok(s.tools.every(t=>t.followed&&t.queryReady&&t.access.query.status==='ready'));
  assert.deepEqual(codingQueryTargets(s),['kimi','minimax']);assert.deepEqual(creativeQueryTargets(s),['minimax']);
  assert.equal(codingRows(s).length,2);
  c.setConnectionPreferences({provider:'kimi',followed:false});
  const next=f.create();next.rescan();await next.refresh();
  assert.equal(next.state().tools.find(t=>t.id==='kimi').followed,false);
  offline=true;await next.refresh();
  assert.equal(next.state().records.length,0);
  assert.equal(relay.mock.callCount(),0);
  fs.unlinkSync(path.join(f.home,'.kimi-code/bin/kimi.exe'));
  assert.equal(next.rescan().tools.find(t=>t.id==='kimi').access.query.status,'component_missing');
});
test('subscription key and explicit legacy choices win, mixed reads never ask Relay to read the other account',async t=>{
  const f=fixture(t);f.options.env.MINIMAX_SUBSCRIPTION_KEY='fixture-not-a-real-key';
  const c=f.create();c.rescan();
  assert.equal(c.state().tools.find(t=>t.id==='minimax').access.query.route,'subscription_api');
  c.setSubscriptionRoute('minimax','relay');
  assert.equal(c.state().tools.find(t=>t.id==='minimax').access.query.route,'relay');
  const relay=t.mock.method(adapters,'relay',async()=>[{provider:'kimi',source:'relay',scope:'wrong-account',fetchedAt:Date.now(),pools:[{id:'quota',unit:'percent',amount:3}]}]);
  await c.query('relay');
  assert.deepEqual(relay.mock.calls[0].arguments[0].relayProviders,['minimax']);
  assert.equal(c.records.length,0);
  c.setSubscriptionRoute('minimax','cli');
  assert.equal(c.state().tools.find(t=>t.id==='minimax').access.query.route,'subscription_cli');
});
test('wrong npm package and missing login files never authorize a query',t=>{
  const f=fixture(t);f.write('.mmx-cli/node_modules/mmx-cli/package.json','{"name":"other"}');
  fs.unlinkSync(path.join(f.home,'.kimi-code/config.toml'));
  assert.equal(subscriptions.probe(f.options).mmx_cli,false);
  const row=f.create().rescan().tools.find(t=>t.id==='kimi');
  assert.equal(row.queryReady,false);assert.equal(row.access.query.status,'login_required');
});

test('Kimi desktop detection rejects CLI peers, non-loopback, expired or ambiguous registrations',t=>{
  const f=fixture(t),desktop=require('../src/kimi-desktop.cjs'),now=Date.now();
  const row={product:'kimi-code-desktop',pid:501,server_id:'fixture',port:23456,host:'127.0.0.1',heartbeat_at:now};
  const set=changes=>f.write('.kimi-code/server/instances/a.json',JSON.stringify({...row,...changes}));
  for(const change of [{product:'kimi-code-cli'},{host:'192.0.2.1'},{port:0},{port:99999},{heartbeat_at:now-150000},{pid:'501'}]){
    set(change);assert.equal(desktop.instance(f.options,now),null);
  }
  set({});assert.equal(desktop.instance(f.options,now).pid,501);
  f.write('.kimi-code/server/instances/b.json',JSON.stringify({...row,pid:502}));
  assert.equal(desktop.instance(f.options,now),null);
});
test('desktop-only Kimi reaches the board without CLI, Python or Relay; verification failures cannot change source',async t=>{
  const f=fixture(t);fs.unlinkSync(path.join(f.home,'.kimi-code/bin/kimi.exe'));
  fs.unlinkSync(path.join(f.home,'.kimi-code/config.toml'));
  f.write('.kimi-code/server/instances/desktop.json',JSON.stringify({product:'kimi-code-desktop',pid:501,server_id:'fixture',port:23456,host:'127.0.0.1',heartbeat_at:Date.now()}));
  const c=f.create();const s=c.rescan();const k=s.tools.find(t=>t.id==='kimi');
  assert.equal(k.access.query.route,'kimi_desktop');assert.equal(k.followed,false);
  const relay=t.mock.method(adapters,'relay',async()=>[]);
  const cli=t.mock.method(subscriptions,'read',async()=>[]);
  const read=t.mock.method(subscriptions,'readDesktop',async()=>[subscriptions.kimiReading(usage,'one','one')]);
  await c.refresh('kimi');assert.equal(c.state().tools.find(t=>t.id==='kimi').onBoard,true);
  read.mock.mockImplementation(async()=>{throw Error('query_failed')});
  await c.refresh('kimi');assert.equal(c.records[0].status,'offline');
  assert.equal(cli.mock.callCount(),0);assert.equal(relay.mock.callCount(),0);
});
