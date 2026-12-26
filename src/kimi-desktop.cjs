'use strict';
// Kimi Code's documented local KAP discovery. Never contact an arbitrary
// server from the instance folder, or follow a redirect with local authority.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const net=require('node:net'),http=require('node:http');
const {execFile}=require('node:child_process');
const exec=require('node:util').promisify(execFile);

function instance({home=os.homedir(),platform=process.platform}={},now=Date.now()){
  if(platform!=='win32')return null;
  const root=path.join(home,'.kimi-code','server','instances');
  try{
    const matches=[];
    for(const name of fs.readdirSync(root).filter(n=>n.endsWith('.json')).slice(0,64)){
      try{
        const file=path.join(root,name),stat=fs.lstatSync(file);
        if(!stat.isFile()||stat.size>16384)continue;
        const d=JSON.parse(fs.readFileSync(file,'utf8'));
        if(d.product!=='kimi-code-desktop'||d.host!=='127.0.0.1'||!Number.isInteger(d.port)||d.port<1024||d.port>65535||
          !Number.isSafeInteger(d.pid)||d.pid<=0||typeof d.server_id!=='string'||!d.server_id||
          !Number.isFinite(d.heartbeat_at)||Math.abs(now-d.heartbeat_at)>120000)continue;
        matches.push({pid:d.pid,port:d.port,id:d.server_id});
      }catch{}
    }
    return matches.length===1?matches[0]:null;
  }catch{return null;}
}

// Check the *established* loopback peer before sending the documented KAP
// authorization. Pin all requests to that single socket. No command-line secrets.
const ownerCheck=[
  "$ErrorActionPreference='Stop'",
  "$p=Get-Process -Id ([int]$env:GAUGE_DESK_PID)",
  "if ($p.ProcessName -ne 'Kimi Code') {exit 1}",
  "$cert=Get-AuthenticodeSignature -LiteralPath $p.Path",
  "if ($cert.Status -ne 'Valid' -or $cert.SignerCertificate.GetNameInfo('SimpleName',$false) -ne 'NOVASCENT PRIVATE LIMITED') {exit 1}",
  "$peer=Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort ([int]$env:GAUGE_DESK_PORT) -RemoteAddress 127.0.0.1 -RemotePort ([int]$env:GAUGE_CLIENT_PORT) -OwningProcess $p.Id -State Established",
  "if (!$peer) {exit 1}"
].join(';');
async function read(options,readAccount){
  const d=instance(options);
  if(!d||process.platform!=='win32')throw Error('cli_missing');
  const host='127.0.0.1',port=d.port;
  const signal=AbortSignal.timeout(25000);
  const socket=net.createConnection({host,port,signal});
  const agent=new http.Agent({keepAlive:true,maxSockets:1});
  let used=false;
  agent.createConnection=(_opts,cb)=>{
    if(used||socket.destroyed){cb(Error('offline'));return;}
    used=true;return socket;
  };
  try{
    await require('node:events').once(socket,'connect');
    socket.once('error',()=>{});
    const system=process.env.SystemRoot;
    await exec(path.join(system,'System32/WindowsPowerShell/v1.0/powershell.exe'),
      ['-NoProfile','-NonInteractive','-Command',ownerCheck],{windowsHide:true,timeout:12000,signal,
        env:{SystemRoot:system,WINDIR:system,GAUGE_DESK_PID:String(d.pid),GAUGE_DESK_PORT:String(port),GAUGE_CLIENT_PORT:String(socket.localPort)}});
    const file=path.join(options.home||os.homedir(),'.kimi-code','server.token');
    const stat=fs.lstatSync(file);
    if(!stat.isFile()||stat.size>4096||socket.destroyed)throw Error('offline');
    const token=fs.readFileSync(file,'utf8').trim();
    if(!token||/[\r\n]/.test(token))throw Error('offline');
    async function get(route){
      if(!['meta','oauth/userinfo','oauth/usage'].includes(route))throw Error('invalid_response');
      const res=await new Promise((resolve,reject)=>{
        const req=http.get({agent,host,port,signal,path:'/api/v1/'+route,headers:{Authorization:'Bearer '+token}},resolve);
        req.on('error',reject);
      });
      if(res.statusCode!==200)throw Error('offline');
      let body='';res.setEncoding('utf8');
      for await(const part of res){body+=part;if(body.length>1000000)throw Error('invalid_response');}
      const raw=JSON.parse(body);
      if(raw.code!==0||!raw.data)throw Error('invalid_response');
      return raw.data;
    }
    const meta=await get('meta');
    if(meta.server_id!==d.id||meta.dangerous_bypass_auth!==false)throw Error('invalid_response');
    return await readAccount(async key=>{
      const data=await get('oauth/'+key);
      if(data.kind!=='ok')throw Error(data.kind==='error'?'query_failed':'login_required');
      return data;
    });
  }catch(e){
    if(signal.aborted)throw Error('timeout');
    throw Error(['account_changed','login_required','invalid_response'].includes(e.message)?e.message:'query_failed');
  }finally{agent.destroy();socket.destroy();}
}
module.exports={instance,read};
