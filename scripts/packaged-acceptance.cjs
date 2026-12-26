// Run against an unpacked Windows distribution. All profiles are synthetic and isolated.
// Usage: node scripts/packaged-acceptance.cjs <exe> <new-evidence-directory>
'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {spawn,spawnSync}=require('node:child_process');
const asar=require('@electron/asar');
const exe=path.resolve(process.argv[2]),out=path.resolve(process.argv[3]);
if(fs.existsSync(out))throw Error('Evidence directory must be new');fs.mkdirSync(out,{recursive:true});
const extracted=path.join(out,'extracted');asar.extractAll(path.join(path.dirname(exe),'resources/app.asar'),extracted);
const {CreditCenter}=require(path.join(extracted,'src/credit-center.cjs'));
const {cleanRecord}=require(path.join(extracted,'src/credit-model.cjs'));
const delay=ms=>new Promise(r=>setTimeout(r,ms)),checks=[],children=[];
function check(ok,label){if(!ok)throw Error(label);checks.push(label);}
function hash(file){return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');}
async function connect(url){const ws=new WebSocket(url);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});let id=0;const pending=new Map();ws.onmessage=e=>{const x=JSON.parse(e.data);if(pending.has(x.id)){const p=pending.get(x.id);pending.delete(x.id);x.error?p.reject(Error(x.error.message)):p.resolve(x.result);}};return {ws,call:(method,params={})=>new Promise((resolve,reject)=>{const key=++id;pending.set(key,{resolve,reject});ws.send(JSON.stringify({id:key,method,params}));})};}
async function launch(name,centerFlag=false){
 const home=path.join(out,name,'home'),data=path.join(home,'roaming','codex-gauge');fs.mkdirSync(home,{recursive:true});
 const env={};for(const k of ['SYSTEMROOT','WINDIR','COMSPEC','TEMP','TMP'])if(process.env[k])env[k]=process.env[k];
 Object.assign(env,{HOME:home,USERPROFILE:home,APPDATA:path.join(home,'roaming'),LOCALAPPDATA:path.join(home,'local'),PATH:path.join(home,'no-tools')});
 const portFile=path.join(data,'DevToolsActivePort');if(fs.existsSync(portFile))fs.unlinkSync(portFile);
 const log=fs.openSync(path.join(out,name,'process.log'),'a');
 const child=spawn(exe,['--remote-debugging-port=0',`--user-data-dir=${data}`,...(centerFlag?['--credit-center']:[])],{env,windowsHide:true,stdio:['ignore',log,log]});children.push(child);fs.closeSync(log);
 let port;for(let i=0;i<150;i++){const f=path.join(data,'DevToolsActivePort');if(fs.existsSync(f)){try{port=Number(fs.readFileSync(f,'utf8').split('\n')[0]);if(port)break;}catch(e){if(!['EBUSY','ENOENT'].includes(e.code))throw e;}}if(child.exitCode!==null)throw Error('Packaged process exited early');await delay(100);}
 if(!port)throw Error('No packaged debugger');
 let targets=[];for(let i=0;i<100;i++){try{targets=await(await fetch(`http://127.0.0.1:${port}/json/list`)).json();}catch{}if(targets.some(t=>t.url.endsWith('/credits.html')))break;await delay(100);}
 const target=targets.find(t=>t.url.endsWith('/credits.html'));if(!target)throw Error('No production center');
 check(target.url.includes('app.asar'),'Production UI loaded from app.asar: '+name);
 const client=await connect(target.webSocketDebuggerUrl);
 async function js(expression){const x=await client.call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(x.exceptionDetails)throw Error(x.exceptionDetails.text+' '+JSON.stringify(x.exceptionDetails.exception));return x.result.value;}
 for(let i=0;i<100;i++){if(await js('!!document.querySelector("#connections-dialog") && !!window.creditCenter'))break;await delay(100);}await delay(350);
 const click=async sel=>{await js(`document.querySelector(${JSON.stringify(sel)}).click()`);await delay(180);};
 const state=()=>js('window.creditCenter.state()');
 async function screenshot(label){const r=await client.call('Page.captureScreenshot');fs.writeFileSync(path.join(out,label+'.png'),Buffer.from(r.data,'base64'));}
 async function stop(){
  // Closing the center only hides it. Close the test application before reusing its profile.
  try{await Promise.race([client.call('Browser.close'),delay(1000)]);}catch{}
  client.ws.close();for(let i=0;i<60&&child.exitCode===null;i++)await delay(100);
  if(child.exitCode===null){if(process.platform==='win32')spawnSync('taskkill',['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});else child.kill();}
  await delay(500);
 }
 return {home,data,js,click,state,screenshot,stop,targets,client};
}
async function main(){
 let a=await launch('blank');let s=await a.state();
 check(s.tools.length===0&&s.records.length===0,'Blank profile inherits no developer accounts, inventory or readings');
 check(await a.js('document.querySelector("#connections-dialog").open'),'First run opens wizard without center flag or CLI');
 check(await a.js('document.querySelectorAll(".quick-grid button").length===8 && !document.querySelector(".flow-catalog")'),'Clean first launch shows common tools before full catalog');
 await a.screenshot('quick-start');
 await a.click('[data-flow=pick][data-provider=runway]');
 check(await a.js('!!document.querySelector("[data-flow=native-connect]")&&document.querySelector("[data-flow=query]").disabled'),'Independent OAuth offered without tools; query waits for authorization');
 await a.screenshot('packaged-connect-zh');await a.stop();
 a=await launch('blank');s=await a.state();check(s.connectionPreferences.step==='connect'&&s.connectionPreferences.activeProvider==='runway','Interrupted selection and step survive packaged restart');
 await a.click('[data-flow=next]');await a.click('[data-flow=done]');s=await a.state();
 check(s.onboardingCompleted&&s.records.length===0,'Skip membership completes wizard without fabricated quota');
 check(await a.js('document.querySelectorAll(".overview-row").length===0'),'Pending setup stays in the manager without an empty overview row');
 await a.click('[data-action=onboarding]');await a.click('[data-flow=catalog]');await a.click('[data-follow=runway]');await a.click('[data-flow=later]');await a.stop();
 a=await launch('blank',true);s=await a.state();check(s.tools.find(t=>t.id==='runway').followed===false,'Explicit hiding survives packaged restart');check(await a.js('document.querySelectorAll(".overview-row").length===0'),'Hidden platform stays off overview');await a.stop();
 a=await launch('guided');
 await a.click('[data-flow=pick][data-provider=jimeng]');
 check(await a.js('!!document.querySelector("[data-flow=copy-setup]")'),'Missing Dreamina offers agent handoff');
 await a.screenshot('quick-jimeng');
 await a.click('[data-flow=rescan]');
 check(await a.js('document.querySelector("#flow-error").textContent.includes("暂时无法")'),'Rescan with no tool reports actionable failure');
 const bin=path.join(a.home,'bin');fs.mkdirSync(bin,{recursive:true});
 const cli=path.join(bin,'dreamina-canvas.exe'),stub=path.join(out,'Synthetic.cs');
 fs.writeFileSync(stub,[
   'using System; using System.IO; class Synthetic { static int Main(string[] args) {',
   'if (String.Join(" ",args)!="auth account --format json --non-interactive")return 1;',
   'Console.WriteLine(File.ReadAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"sample.json")));return 0;} }'
 ].join('\n'));
 const built=spawnSync(path.join(process.env.SystemRoot,'Microsoft.NET/Framework64/v4.0.30319/csc.exe'),['/nologo','/out:'+cli,stub],{windowsHide:true,encoding:'utf8'});
 if(built.status!==0)throw Error(built.stdout||'Synthetic CLI failed to compile');
 const sample=path.join(bin,'sample.json');fs.writeFileSync(sample,JSON.stringify({ok:false,error:{code:'login_required'}}));
 await a.click('[data-flow=rescan]');
 for(let i=0;i<50&&(await a.state()).tools.find(t=>t.id==='jimeng').access.query.status!=='login_required';i++)await delay(100);
 check((await a.state()).tools.find(t=>t.id==='jimeng').access.query.status==='login_required','Installed CLI with no login prompts for sign-in');
 fs.writeFileSync(sample,JSON.stringify({ok:true,data:{availableCredits:0,userId:'demo'}}));
 await a.click('[data-flow=rescan]');
 for(let i=0;i<50&&!(await a.state()).records.length;i++)await delay(100);
 check((await a.state()).records.some(r=>r.provider==='jimeng'&&r.pools[0].amount===0),'Rescan reads a real zero from the synthetic CLI');
 await a.click('[data-flow=back]');
 check(await a.js('document.querySelector(".quick-ready")?.textContent.includes("即梦")'),'Quota result shown on quick start');
 await a.screenshot('quick-read');
 await a.click('[data-flow=pick][data-provider=kimi]');
 check(await a.js('!!document.querySelector("[data-component=console]")'),'Kimi without Relay offers official console');
 check(await a.js('!!document.querySelector("[data-flow=copy-setup][data-provider=kimi]")'),'Kimi offers local CLI sign-in without Relay');
 await a.screenshot('quick-kimi');
 await a.click('[data-flow=manual]');
 await a.js(`(() => {const f=document.querySelector('#manual-form');f.elements.account.value='Sample';f.elements.amount.value='14';f.elements.unit.value='percent';f.requestSubmit();})()`);
 await delay(300);
 check((await a.state()).records.some(r=>r.provider==='kimi'&&r.source==='manual'&&r.pools[0].amount===14),'Kimi manual recovery stored separately');
 await a.click('[data-flow=back]');
 await a.click('[data-flow=pick][data-provider=minimax]');
 check(await a.js('!!document.querySelector("[data-flow=copy-setup][data-provider=minimax]")'),'MiniMax offers mmx without Relay or a pasted key');
 await a.screenshot('quick-minimax');
 await a.click('[data-flow=api]');
 check(await a.js('document.querySelector("#connect-dialog").open && document.querySelector("#connect-dialog").textContent.includes("Subscription Key")'),'MiniMax opens correct subscription form');
 await a.click('#connect-cancel');await a.click('[data-flow=back]');
 await a.click('[data-flow=language]');
 await a.client.call('Emulation.setDeviceMetricsOverride',{width:700,height:560,deviceScaleFactor:1,mobile:false});
 await a.screenshot('quick-small-en');
 check(await a.js('document.documentElement.lang==="en" && document.querySelector(".flow-content").scrollWidth<=document.querySelector(".flow-content").clientWidth && document.querySelector("#connections-dialog [data-flow=done]").getBoundingClientRect().bottom<=innerHeight'),'English narrow window keeps overview action visible');
 await a.click('[data-flow=done]');await a.stop();
 // Profile with no Python, no Relay, no shell PATH. Simulate the official npm entry points.
 const localHome=path.join(out,'subscriptions','home');
 const write=(file,body)=>{const dest=path.join(localHome,file);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,body);};
 write('.mmx/config.json','{}');write('.kimi-code/config.toml','');
 write('.mmx-cli/node_modules/mmx-cli/package.json','{"name":"mmx-cli"}');
 write('.mmx-cli/node_modules/mmx-cli/dist/mmx.mjs',`
   if(process.argv.slice(2,4).join(" ")!=="quota show")process.exit(2);
   console.log(JSON.stringify({base_resp:{status_code:0},model_remains:[{model_name:'general',current_interval_status:1,current_interval_remaining_percent:34,end_time:Date.now()+900000}]}));`);
 write('.kimi-code/node_modules/@moonshot-ai/kimi-code/package.json','{"name":"@moonshot-ai/kimi-code"}');
 write('.kimi-code/node_modules/@moonshot-ai/kimi-code/dist/main.mjs',`
   import http from 'node:http';
   if(process.argv.slice(2).join(" ")!=="web --json --host 127.0.0.1 --port 0")process.exit(2);
   const server=http.createServer((req,res)=>{
     if(req.headers.authorization!=='Bearer synthetic-only'||req.method!=='GET')process.exit(3);
     const info=req.url==='/api/v1/oauth/userinfo';
     if(!info&&req.url!=='/api/v1/oauth/usage')process.exit(4);
     res.end(JSON.stringify({code:0,data:info?{kind:'ok',userInfo:{userId:'synthetic-subscriber'}}:{kind:'ok',quota:{usages:{monthCode:{usedRatio:0.25,resetAt:new Date(Date.now()+900000).toISOString()}}}}}));
   });
   server.listen(0,'127.0.0.1',()=>console.log(JSON.stringify({origin:'http://127.0.0.1:'+server.address().port,token:'synthetic-only'})));
   setTimeout(()=>process.exit(1),30000);`);
 a=await launch('subscriptions');
 for(let i=0;i<100&&(await a.state()).records.length<2;i++)await delay(100);
 s=await a.state();
 for(const [id,amount] of [['kimi',75],['minimax',34]]){
   const t=s.tools.find(t=>t.id===id);
   check(t?.followed&&t.access.query.route==='subscription_cli'&&t.records[0]?.pools[0].amount===amount&&!!t.records[0]?.pools[0].resetsAt,id+' automatic packaged CLI reading with no Relay');
 }
 check(!/synthetic-only|synthetic-subscriber/.test(JSON.stringify(s)+fs.readFileSync(path.join(a.data,'credit-center.json'),'utf8')),'Temporary Kimi token and raw user id stay out of storage and renderer');
 await a.screenshot('quick-subscriptions');await a.click('[data-flow=done]');await a.screenshot('subscriptions-overview');
 await a.js('window.creditCenter.action("badge")');
 const panelTarget=a.targets.find(t=>t.url.includes('index.html?view=panel'));
 check(!!panelTarget,'Coding panel target exists');
 const panelClient=await connect(panelTarget.webSocketDebuggerUrl);
 try{
   const evaluate=async expression=>(await panelClient.call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true})).result.value;
   await evaluate('document.querySelector("#tab-coding").click()');
   for(let i=0;i<50&&!await evaluate('document.querySelector(".coding-card")!==null');i++)await delay(100);
   const names=await evaluate('Array.from(document.querySelectorAll(".coding-card .creative-row-top strong"),n=>n.textContent)');
   check(names?.length===2&&names.includes('Kimi')&&names.includes('MiniMax'),'Only measured coding tools appear on opening the panel');
   const shot=await panelClient.call('Page.captureScreenshot');
   fs.writeFileSync(path.join(out,'coding-active-only.png'),Buffer.from(shot.data,'base64'));
 }finally{panelClient.ws.close();}
 await a.stop();
 // Construct legacy-shaped data using packaged model, not any real user files.
 const home=path.join(out,'legacy','home'),data=path.join(home,'roaming','codex-gauge');fs.mkdirSync(data,{recursive:true});
 const c=new CreditCenter(data,{home,env:{PATH:''}});c.rescan();
 for(const [provider,amount,status] of [['runway',0,'ready'],['suno',9,'offline'],['minimax',null,'ready']]){c.ensureTool(provider);c.put(cleanRecord({provider,scope:'synthetic-account',account:'Synthetic acceptance',source:'api',identityVerified:true,fetchedAt:Date.now(),status,pools:[{id:'effective',amount,unit:'credits'}]}),false);}
 const record=c.records.find(r=>r.provider==='runway');c.setRule(record.id+'/effective',{notify:false});c.setUserDate({provider:'runway',recordId:record.id,poolId:'effective',account:'Synthetic acceptance',label:'Credits',poolType:'subscription',expiryDate:'2030-01-31',monthlyDay:2,notify:true});c.persist();
 const file=path.join(data,'credit-center.json'),legacy=JSON.parse(fs.readFileSync(file));delete legacy.connectionPreferences;delete legacy.onboardingCompleted;legacy.records.find(r=>r.provider==='suno').status='offline';fs.writeFileSync(file,JSON.stringify(legacy));
 const settings={language:'en',theme:'dark',autostart:false,notifications:false,resetNews:false,resetReminders:false};fs.writeFileSync(path.join(data,'settings.json'),JSON.stringify({settings,ledger:{'synthetic-reminder':true}}));
 // Disabled synthetic pairing reference: no secret decryption or real extension connection.
 const pair=path.join(data,'browser-link.json');fs.writeFileSync(pair,JSON.stringify({version:1,enabled:false,port:0,cipher:'synthetic-unused',clientRef:'synthetic-client'}));const pairHash=hash(pair);
 a=await launch('legacy',true);s=await a.state();
 check(s.onboardingCompleted&&!await a.js('document.querySelector("#connections-dialog").open'),'Legacy upgrade does not reopen first-run wizard');
 check(s.language==='en'&&s.dark,'Legacy language and theme retained');
 check(s.records.some(r=>r.id===record.id)&&s.tools.find(t=>t.id==='runway').userDates.some(d=>d.recordId===record.id),'Legacy account and date references retained');
 check(s.records.find(r=>r.provider==='runway').pools[0].amount===0,'Legitimate zero retained');
 check(s.records.find(r=>r.provider==='suno').pools[0].amount===9&&s.records.find(r=>r.provider==='suno').status!=='ready','Failed old amount retained with non-ready status');
 check(s.records.find(r=>r.provider==='minimax').pools[0].amount===null,'Unknown amount remains unknown');
 check(s.rules[record.id+'/effective'].notify===false,'Per-pool reminder choice retained');
 check(await a.js('!document.querySelector(".overview-row[data-provider=minimax]") && !!document.querySelector(".overview-row[data-provider=runway]")'),'Legacy unmeasured platform hidden while a zero with an explicit date survives');
 await a.screenshot('packaged-legacy-en');
 await a.click('.overview-row[data-provider="suno"] [data-action="details"]');
 await a.click('#tool-dialog [data-action="user-dates"]');
 check(await a.js('(() => { const v=document.querySelector("#date-entry-form").elements.verifyWithoutAmount;return v.disabled&&!v.checked; })()'),'Unknown-balance verification is an explicit opt-in and needs an expiry date');
 await a.js(`(() => { const form=document.querySelector('#date-entry-form');const e=form.elements;
   e.target.value='';e.target.dispatchEvent(new Event('change',{bubbles:true}));
   e.account.value='Sample Suno';e.label.value='Sample credits';e.expiryDate.value='2030-02-01';e.expiryDate.dispatchEvent(new Event('input',{bubbles:true}));
   e.verifyWithoutAmount.click();form.requestSubmit(); })()`);
 for(let i=0;i<50&&await a.js('document.querySelector("#date-entry-dialog").open');i++)await delay(100);
 s=await a.state();
 check(s.tools.find(t=>t.id==='suno').userDates.some(d=>d.expiryDate==='2030-02-01'&&d.verifyWithoutAmount&&!d.recordId),'A date-only verification saves without claiming it matches a current balance');
 const badge=a.targets.find(t=>t.url.includes('/index.html'));check(!!badge,'Original badge renderer is present');{const b=await connect(badge.webSocketDebuggerUrl);const r=await b.call('Runtime.evaluate',{expression:'window.gauge.state()',awaitPromise:true,returnByValue:true});check(['cli_missing','offline','connecting'].includes(r.result.value.status),'Original badge handles absent Codex CLI');b.ws.close();}
 await a.stop();check(hash(pair)===pairHash,'Browser pairing reference preserved byte-for-byte');const stored=JSON.parse(fs.readFileSync(path.join(data,'settings.json')));check(stored.ledger['synthetic-reminder']===true&&stored.settings.language==='en'&&stored.settings.autostart===false,'Original badge settings and reminder ledger preserved');
 fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({passed:checks.length,checks,exeSha256:hash(exe),asarSha256:hash(path.join(path.dirname(exe),'resources/app.asar')),scope:'Actual packaged main/preload/UI; empty tool PATH and synthetic legacy profile on Windows host. No provider OAuth, paid requests, physical clean-machine install, OS installer execution or Mac validation.'},null,2));console.log(JSON.stringify({passed:checks.length}));
}
main().catch(e=>{fs.writeFileSync(path.join(out,'error.txt'),e.stack);console.error(e.message);process.exitCode=1;}).finally(()=>{for(const c of children)if(c.exitCode===null){if(process.platform==='win32')spawnSync('taskkill',['/PID',String(c.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});else c.kill();}});
