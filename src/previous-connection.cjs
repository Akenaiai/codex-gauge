'use strict';
// Only for an explicitly selected, previously used Codex connection. This is a
// per-Gauge preference. No global config edit, login, secret export or model turn.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {entriesToml,canonical,hash}=require('./catalog.cjs');
const {readOnlyMcp}=require('./codex-mcp-credit.cjs');
const {cleanRecord}=require('./credit-model.cjs');
const {klingRecord}=require('./creative-providers.cjs');
const {tapnowRecord,ENDPOINT}=require('./tapnow-credit.cjs');
const endpoints={kling:'https://klingai.com/mcp',tapnow:ENDPOINT};

function configured(id,{home=os.homedir()}={}){
  if(!Object.hasOwn(endpoints,id))return false;
  try{
    const raw=fs.readFileSync(path.join(home,'.codex','config.toml'),'utf8');
    const entries=entriesToml(raw).filter(e=>e.kind==='mcp'&&canonical(e.name)===id);
    if(entries.length!==1||entries[0].name!==id)return false;
    // Accept only the simple official URL stanza. Reject shell servers,
    // overrides, ambiguous duplicates and provider-specific sub-tables.
    let active=false,found=false,seen=false;
    for(const line of raw.split(/\r?\n/)){
      const text=line.trim();
      if(!text||text.startsWith('#'))continue;
      if(text.startsWith('[')){
        active=text==='[mcp_servers.'+id+']';
        if(!active&&text.replace(/["'\s]/g,'').startsWith('[mcp_servers.'+id+'.'))return false;
        continue;
      }
      if(!active)continue;
      if(/^enabled\s*=\s*(true|false)\s*(#.*)?$/.test(text)&&!seen){seen=true;continue;}
      const match=text.match(/^url\s*=\s*(['"])([^'"]+)\1\s*(#.*)?$/);
      if(found||!match||match[2]!==endpoints[id])return false;
      found=true;
    }
    return found;
  }catch{return false;}
}
function eligible(id,records){
  if(!Object.hasOwn(endpoints,id))return false;
  return records.some(r=>r.provider===id&&r.source==='mcp'&&(id==='kling'?r.identityVerified:
    r.id==='tapnow:'+hash('tapnow-mcp:'+hash('tapnow'))));
}
async function read(id,records,options={},expectedId=null){
  try{return await once(id,records,options,expectedId);}
  catch(error){
    // A provider may lose the first non-inference session during startup.
    // One fresh context only. Transport-level RPC retries are handled separately.
    if(error.message!=='query_failed'||['disabled','cancelled','authenticationRequired'].includes(error.connectionState?.runtime))throw error;
    await new Promise(resolve=>setTimeout(resolve,1500));
    if(options.isCurrent&&!options.isCurrent())throw Error('authorization_cancelled');
    return once(id,records,options,expectedId);
  }
}
async function once(id,records,options={},expectedId=null){
  if(!eligible(id,records)||!configured(id,options))throw Error('configuration_invalid');
  const tool=id==='kling'?'query_membership_and_credits':'get_tapies_balance';
  const row=await readOnlyMcp(id,[tool],async call=>{
    const first=await call(tool);
    return id==='kling'?klingRecord(first,await call(tool),'mcp',id):tapnowRecord(first,id);
  },{...options,allowDisabled:true});
  const current=cleanRecord(row);
  if((id==='kling'&&!current.identityVerified)||(expectedId&&current.id!==expectedId)||
    !records.some(r=>r.provider===id&&r.source==='mcp'&&r.id===current.id))throw Error('account_changed');
  return row;
}
module.exports={read,configured,eligible};
