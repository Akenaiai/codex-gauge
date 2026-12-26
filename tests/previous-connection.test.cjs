const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {EventEmitter}=require('node:events');
const previous=require('../src/previous-connection.cjs');
const {CreditCenter}=require('../src/credit-center.cjs');
const {cleanRecord}=require('../src/credit-model.cjs');
const {klingRecord}=require('../src/creative-providers.cjs');
const {tapnowRecord,ENDPOINT}=require('../src/tapnow-credit.cjs');
const kling={userId:'original',availableRemainCredits:84};
const balance={kind:'tapnow.tapies_balance.v1',unit:'tapies',wallet:{available:6,total:6,on_hold:0},spendable_tapies:3};
function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gauge-previous-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  fs.mkdirSync(path.join(dir,'.codex'));
  const file=path.join(dir,'.codex/config.toml');
  const config='[mcp_servers.kling]\nenabled = false\nurl = "https://klingai.com/mcp"\n[mcp_servers.tapnow]\nenabled = false\nurl = "'+ENDPOINT+'"\n[mcp_servers.unrelated]\nenabled=true\n';
  fs.writeFileSync(file,config);
  const binary=path.join(dir,'codex.exe');fs.writeFileSync(binary,'');
  const calls=[],nativeMcp=new EventEmitter();
  nativeMcp.state=id=>['kling','tapnow'].includes(id)?{selected:id==='tapnow',connected:id==='tapnow',error:id==='tapnow'?'login_required':null}:null;
  nativeMcp.read=async()=>{throw Error('login_required');};
  const opts={home:dir,env:{PATH:dir,CODEX_GAUGE_CLI:binary},platform:'win32',nativeMcp,rpcFactory:()=>({
    start(){},stop(){},notify(){},async call(method,args){
      calls.push({method,args});
      if(method==='thread/start')return {thread:{id:'isolated'}};
      if(method==='mcpServerStatus/list')return {data:[{name:args.serverName,runtimeStatus:'connected',authStatus:'oAuth',tools:{query_membership_and_credits:{},get_tapies_balance:{}}}]};
      if(method==='mcpServer/tool/call')return {structuredContent:args.server==='kling'?kling:balance};
      return {};
    }
  })};
  const center=new CreditCenter(dir,opts);
  for(const r of [klingRecord(kling,kling,'mcp','kling'),tapnowRecord(balance,'tapnow')]){
    center.ensureTool(r.provider);center.put(cleanRecord(r),false);center.retireProvider(r.provider);
  }
  center.rescan();
  return {center,opts,dir,file,config,calls};
}
test('previous Codex route is opt-in, read-only and pinned across restart without a global configuration change',async t=>{
  const {center,opts,dir,file,config,calls}=fixture(t);
  assert.equal(center.access({id:'kling'}).query.route,'native_mcp');
  assert.equal(calls.length,0);
  for(const id of ['kling','tapnow'])await center.restorePrevious(id);
  const next=new CreditCenter(dir,opts);next.rescan();await next.refresh();
  for(const id of ['kling','tapnow']){
    const tool=next.state().tools.find(t=>t.id===id);
    assert.equal(tool.access.query.route,'codex_quota');assert.equal(tool.access.query.status,'ready');
    assert.equal(tool.records.length,1);assert.equal(tool.records[0].identityVerified,id==='kling');
  }
  assert.equal(fs.readFileSync(file,'utf8'),config);
  const starts=calls.filter(c=>c.method==='thread/start');
  assert.equal(starts.length,4);
  for(const {args} of starts){
    assert.equal(args.ephemeral,true);assert.equal(args.config.mcp_servers.unrelated.enabled,false);
    assert.equal(Object.values(args.config.mcp_servers).filter(m=>m.enabled).length,1);
  }
  assert.deepEqual([...new Set(calls.filter(c=>c.method==='mcpServer/tool/call').map(c=>c.args.tool))].sort(),['get_tapies_balance','query_membership_and_credits']);
  assert.ok(!calls.some(c=>c.method==='turn/start'));
  next.setConnectionPreferences({provider:'tapnow',followed:false});
  const count=calls.length;await next.query('tapnow');assert.equal(calls.length,count);
});
test('unknown, ambiguous or changed servers cannot be activated; no switch on account mismatch',async t=>{
  const {center,opts,file,config,calls}=fixture(t);
  await assert.rejects(center.restorePrevious('recraft'));
  for(const text of [config.replace(ENDPOINT,'https://example.invalid/mcp'),config+'[mcp_servers.tapnow]\nurl="'+ENDPOINT+'"',config.replace('url = "'+ENDPOINT+'"','command = "untrusted"'),config+'[mcp_servers.tapnow.env]\nANY="test"']){
    fs.writeFileSync(file,text);assert.equal(previous.configured('tapnow',opts),false);await assert.rejects(center.restorePrevious('tapnow'));
  }
  assert.equal(calls.length,0);fs.writeFileSync(file,config);
  const other={userId:'other',availableRemainCredits:16};
  center.records=[cleanRecord(klingRecord(other,other,'mcp','kling'))];
  await assert.rejects(center.restorePrevious('kling'),/account_changed/);
  assert.deepEqual(center.previousConnections,{});
});
test('failed persistence rolls back the selection and prior account record',async t=>{
  const {center}=fixture(t);const records=structuredClone(center.records);
  center.store.save=()=>{throw Error('disk')};
  await assert.rejects(center.restorePrevious('tapnow'),/storage_failed/);
  assert.deepEqual(center.previousConnections,{});assert.deepEqual(center.records,records);
});

test('a temporary upstream failure gets one fresh read-only session; authorization and limits never retry',async t=>{
  const {opts,center}=fixture(t);
  const factory=opts.rpcFactory;
  for(const [message,error] of [['401 Unauthorized','login_required'],['权限不足','permission_denied'],['429 too many requests','rate_limited'],['temporary upstream failure',null]]){
    let attempts=0;
    const options={...opts,rpcFactory:()=>{
      const rpc=factory(),call=rpc.call;attempts++;
      rpc.call=async(method,args)=>method==='mcpServer/tool/call'&&attempts===1?{isError:true,content:[{type:'text',text:message}]}:call(method,args);
      return rpc;
    }};
    const result=previous.read('tapnow',center.records,options);
    if(error){await assert.rejects(result,e=>e.message===error);assert.equal(attempts,1);}
    else{const r=await result;assert.equal(r.pools[0].amount,3);assert.equal(attempts,2);}
  }
});
