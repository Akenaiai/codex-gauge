'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawn}=require('node:child_process');
const {hash}=require('./catalog.cjs');

// Probe known user installs only. Never read an OAuth store or execute a shell shim.
function file(p){try{return fs.statSync(p).isFile();}catch{return false;}}
function locate(id,{home=os.homedir(),env=process.env,platform=process.platform}={}){
  if(!['kimi','minimax'].includes(id))return null;
  const kimi=id==='kimi',win=platform==='win32';
  const native=path.join(home,'.kimi-code','bin',win?'kimi.exe':'kimi');
  if(kimi&&file(native))return {exe:native,args:[]};
  const pkg=kimi?'@moonshot-ai/kimi-code':'mmx-cli';
  const entry=kimi?'dist/main.mjs':'dist/mmx.mjs';
  const roots=[path.join(home,kimi?'.kimi-code':'.mmx-cli')];
  if(win&&env.APPDATA)roots.push(path.join(env.APPDATA,'npm'));
  const dirs=(env.PATH||'').split(path.delimiter).filter(dir=>path.isAbsolute(dir));
  if(!win&&home===os.homedir()&&env===process.env)dirs.push('/opt/homebrew/bin','/usr/local/bin');
  for(const dir of dirs){
    if(!file(path.join(dir,(kimi?'kimi':'mmx')+(win?'.cmd':''))))continue;
    roots.push(dir,path.resolve(dir,'../lib'));
  }
  if(win&&env.APPDATA){
    const fnm=path.join(env.APPDATA,'fnm','node-versions');
    try{for(const v of fs.readdirSync(fnm).sort((a,b)=>b.localeCompare(a,undefined,{numeric:true})).slice(0,20))
      roots.push(path.join(fnm,v,'installation'));}catch{}
  }
  for(const root of new Set(roots)){
    const dir=path.join(root,'node_modules',pkg),script=path.join(dir,entry);
    if(!file(script))continue;
    try{
      const manifest=JSON.parse(fs.readFileSync(path.join(dir,'package.json'),'utf8'));
      if(manifest.name===pkg)return {exe:process.execPath,args:[script]};
    }catch{}
  }
  return null;
}
function probe(options={}){
  const home=options.home||os.homedir();
  return {kimi_desktop:!!require('./kimi-desktop.cjs').instance(options),kimi_cli:!!locate('kimi',options),mmx_cli:!!locate('minimax',options),
    kimi_profile:file(path.join(home,'.kimi-code','config.toml')),
    mmx_profile:['config.json','credentials.json'].some(n=>file(path.join(home,'.mmx',n)))};
}
function fail(code='invalid_response'){throw Error(code);}
function percent(n){
  if(typeof n!=='number'||!Number.isFinite(n)||n<0||n>100)fail();
  return n;
}
const windows={
  limit5h:['5 小时','5 hours'],limit7d:['7 天','7 days'],limit30d:['30 天','30 days'],
  limitMonth:['月额度','Monthly quota'],monthCode:['月编程额度','Monthly coding'],monthTotal:['月总额度','Monthly total']
};
function kimiReading(data,before,after){
  if(!before||!after)fail('login_required');
  if(before!==after)fail('account_changed');
  const pools=[];
  for(const [id,[label,labelEn]] of Object.entries(windows)){
    const item=data?.quota?.usages?.[id];
    if(item?.usedRatio==null)continue;
    if(typeof item.usedRatio!=='number')fail();
    const amount=percent(100-item.usedRatio*100);
    const date=typeof item.resetAt==='string'?Date.parse(item.resetAt):NaN;
    pools.push({id:id.toLowerCase(),label,labelEn,amount:Math.round(amount*1e6)/1e6,unit:'percent',resetsAt:Number.isFinite(date)?date:null});
  }
  if(!pools.length)fail();
  return {provider:'kimi',scope:'kimi-code:'+hash(before),identityVerified:true,account:'Kimi Code',source:'cli',fetchedAt:Date.now(),pools};
}
const intervals=[['current_interval','当前时段','Current interval','end_time'],['current_weekly','周额度','Weekly quota','weekly_end_time']];
function mmxReading(data){
  if(data?.base_resp?.status_code!==0)fail([1004,2049,2057].includes(data?.base_resp?.status_code)?'login_required':'query_failed');
  if(!Array.isArray(data.model_remains))fail();
  const general=data.model_remains.filter(m=>m?.model_name==='general');
  if(general.length!==1)fail();
  const item=general[0],pools=[];
  for(const [id,label,labelEn,end] of intervals){
    const status=item[id+'_status'],raw=item[id+'_remaining_percent'];
    if(status===3||raw==null&&status!==2)continue;
    if(status!=null&&![1,2].includes(status))continue;
    const five=id==='current_interval'&&item.end_time-item.start_time===18000000;
    pools.push({id,label:five?'5 小时':label,labelEn:five?'5 hours':labelEn,unit:'percent',
      amount:status===2?0:percent(raw),resetsAt:Number.isSafeInteger(item[end])&&item[end]>1e11?item[end]:null});
  }
  if(!pools.length)fail();
  const videos=data.model_remains.filter(m=>m?.model_name==='video');
  if(videos.length===1){
    const v=videos[0],active=intervals.map(([id])=>id).filter(id=>[1,2].includes(v[id+'_status']));
    const absent=intervals.every(([id])=>v[id+'_status']===3&&v[id+'_total_count']===0);
    const amounts=active.map(id=>v[id+'_status']===2?0:v[id+'_remaining_percent']);
    const amount=amounts.includes(0)?0:amounts.length&&amounts.every(n=>Number.isFinite(n)&&n>=0&&n<=100)?Math.min(...amounts):null;
    if(absent||amount!=null)pools.push({id:'video',resource:'video',label:'视频权益',labelEn:'Video entitlement',unit:'percent',amount,
      entitlement:absent?'not_in_plan':amount===0?'exhausted':'available'});
  }
  // mmx quota supplies no stable account id. Do not attach cross-account alerts or rules.
  return {provider:'minimax',scope:'mmx-current',identityVerified:false,account:'MiniMax · mmx',source:'cli',fetchedAt:Date.now(),pools};
}
async function kimiRead(ready,signal){
  const url=new URL(ready.origin);
  if(url.protocol!=='http:'||url.hostname!=='127.0.0.1'||!url.port||url.origin!==ready.origin||
    typeof ready.token!=='string'||!ready.token||ready.token.length>4096)fail();
  async function get(endpoint){
    const res=await fetch(url.origin+'/api/v1/oauth/'+endpoint,{signal,redirect:'error',headers:{Authorization:'Bearer '+ready.token}});
    if(!res.ok)fail([401,403].includes(res.status)?'login_required':'query_failed');
    const chunks=[];let bytes=0;
    for await(const chunk of res.body){bytes+=chunk.length;if(bytes>1e6)fail();chunks.push(chunk);}
    const raw=JSON.parse(Buffer.concat(chunks).toString('utf8')),data=raw.data??raw;
    if(raw.code!=null&&raw.code!==0)fail('query_failed');
    if(data.kind!=='ok')fail(['not_logged_in','unauthorized','not_login','not_authenticated'].includes(data.kind)?'login_required':'query_failed');
    return data;
  }
  return readAccount(get);
}
async function readAccount(get){
  async function user(){
    const info=(await get('userinfo')).userInfo;
    const id=info?.userId??info?.id??info?.uid??info?.user_id;
    return typeof id==='string'||Number.isSafeInteger(id)?String(id):null;
  }
  const before=await user();
  if(!before)fail('login_required');
  const usage=await get('usage');
  return kimiReading(usage,before,await user());
}
async function read(id,options={}){
  const cmd=locate(id,options);
  if(!cmd)fail('cli_missing');
  const kimi=id==='kimi',env={};
  for(const [key,val] of Object.entries(options.env||process.env))
    if(/^(PATH|HOME|USERPROFILE|APPDATA|LOCALAPPDATA|SystemRoot|WINDIR|TEMP|TMP|TMPDIR|LANG|LC_ALL|HTTPS?_PROXY|NO_PROXY|ALL_PROXY)$/i.test(key))env[key]=val;
  if(cmd.args.length&&process.versions.electron)env.ELECTRON_RUN_AS_NODE='1';
  const args=kimi?['web','--json','--host','127.0.0.1','--port','0']:['quota','show','--output','json','--non-interactive','--quiet','--timeout','15'];
  const controller=new AbortController();
  const child=spawn(cmd.exe,[...cmd.args,...args],{env,cwd:os.tmpdir(),shell:false,windowsHide:true,stdio:['ignore','pipe','ignore']});
  const close=()=>{if(child.exitCode===null&&!child.killed)child.kill();};
  process.once('exit',close);
  let timer;
  try{
    const payload=await new Promise((resolve,reject)=>{
      const stop=code=>reject(Error(code));
      timer=setTimeout(()=>{controller.abort();stop('timeout');},25000);
      let text='';
      child.stdout.setEncoding('utf8');
      child.stdout.on('data',chunk=>{
        text+=chunk;
        if(text.length>1e6)return stop('invalid_response');
        if(kimi&&text.includes('\n'))resolve(text.split('\n',1)[0]);
      });
      child.once('error',()=>stop('cli_missing'));
      child.once('close',code=>{
        if(!kimi&&code===0)return resolve(text);
        stop(!kimi&&code===3?'login_required':'query_failed');
      });
    });
    const data=JSON.parse(payload);
    return [kimi?await kimiRead(data,controller.signal):mmxReading(data)];
  }catch(e){
    if(controller.signal.aborted)fail('timeout');
    fail(['invalid_response','login_required','cli_missing','account_changed'].includes(e.message)?e.message:'query_failed');
  }finally{
    clearTimeout(timer);controller.abort();
    process.removeListener('exit',close);close();
  }
}
async function readDesktop(options={}){
  const row=await require('./kimi-desktop.cjs').read(options,readAccount);
  return [{...row,account:'Kimi Code Desktop'}];
}
module.exports={probe,read,readDesktop,kimiReading,mmxReading};
