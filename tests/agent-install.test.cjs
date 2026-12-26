const {test} = require('node:test');
const assert = require('node:assert/strict');
const os=require('node:os'),fs=require('node:fs'),path=require('node:path');
const {installWindows}=require('../scripts/install-local.cjs');
const {agentSetup,connectionSource}=require('../src/connection-capabilities.cjs');
const {CreditCenter}=require('../src/credit-center.cjs');

function scratch(t){
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'Gauge Test '));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  return home;
}
test('Windows source install refuses collisions and removes only private staging after failure',t=>{
  const home=scratch(t),programs=path.join(home,'Programs'),menu=path.join(home,'Menu');
  const install=()=>installWindows({programs,menu,compile(){throw Error('synthetic build failed');}});
  assert.throws(install,/synthetic build failed/);
  assert.deepEqual(fs.readdirSync(programs),[]);
  for(const file of [path.join(programs,'Codex Gauge','Codex Gauge.exe'),path.join(programs,'Codex Gauge Source'),path.join(menu,'Codex Gauge (Source).lnk')]){
    fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,'existing');
    assert.throws(install,/Nothing replaced/);assert.equal(fs.readFileSync(file,'utf8'),'existing');fs.unlinkSync(file);
  }
});
test('agent setup uses only public catalog sources and rejects non-CLI, custom and untrusted input',()=>{
  for(const id of ['jimeng','codex','xyq','kimi','minimax']){
    const zh=agentSetup(id,'zh-CN'),en=agentSetup(id,'en');
    const url=connectionSource(id,'cli')||connectionSource(id);
    assert.ok(url&&zh.includes(url));assert.ok(en.includes(url));
    assert.match(zh,/不消费/);assert.match(en,/sign in myself/);
  }
  for(const id of ['unsupported','__proto__','https://example.invalid',null])assert.equal(agentSetup(id),null);
  assert.equal(connectionSource('kimi','console'),'https://www.kimi.com/code/console');
  assert.equal(connectionSource('xyq','console'),null);
});
test('GUI launch discovers supported per-user tools without shell PATH, without claiming sign-in',t=>{
  const home=scratch(t),env={PATH:'',APPDATA:path.join(home,'AppData','Roaming')};
  for(const name of ['bin/dreamina-canvas.exe','.kimi-code/bin/kimi.exe','AppData/Roaming/npm/node_modules/@pippit-dev/cli/bin/pippit-tool-cli.exe']){
    const file=path.join(home,name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,'fixture');
  }
  const c=new CreditCenter(path.join(home,'state'),{home,env,platform:'win32'}),s=c.rescan();
  const get=id=>s.tools.find(t=>t.id===id);
  for(const id of ['jimeng','kimi','xyq']){
    assert.ok(get(id).access.discovery.found);assert.equal(get(id).followed,false);
    assert.equal(get(id).access.reading.status,'none');
  }
  assert.equal(get('jimeng').queryReady,true);assert.equal(get('xyq').queryReady,true);
  assert.equal(get('kimi').queryReady,false);
});
