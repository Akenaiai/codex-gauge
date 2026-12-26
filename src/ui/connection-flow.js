/* Platform choices are local preferences, separate from discovery and quota evidence. */
window.connectionFlow={create({api,t,esc,connect,manual,browser,overview}){
  const dialog=document.createElement('dialog');dialog.id='connections-dialog';dialog.setAttribute('aria-labelledby','connections-title');document.body.append(dialog);
  let state={tools:[],connectionCatalog:[]},opened=false,pending=false,search='',mode='quick',feedback='',expanded=false,step='choose',active=null,error='';
  const localized=value=>document.documentElement.lang==='en'?value?.en:value?.zh;
  const title=p=>document.documentElement.lang==='en'?p.nameEn:p.name;
  const tool=id=>state.tools.find(p=>p.id===id);
  const selected=id=>tool(id)?.followed===true;
  const entries=()=>[...(state.connectionCatalog||[]),...state.tools.filter(p=>!state.connectionCatalog?.some(c=>c.provider===p.id)).map(p=>({provider:p.id,name:p.name,nameEn:p.name,route:'unsupported',components:[],limits:{zh:'此工具尚无已验证的自动额度入口，可保留本人记录。',en:'No verified automatic quota reader for this tool; manual records remain available.'}}))];
  const label=p=>{
    const a=tool(p.provider)?.access;
    return ({ready:a?.reading.status==='zero'?t('已查到：零余额','Verified zero balance'):a?.reading.status==='unknown'?t('已查询：金额未知','Read; amount unknown'):t('已读到额度','Quota read'),unsupported:t('暂不支持自动查询','Automatic query unsupported'),component_missing:t('需要组件','Component needed'),connection_required:t('需要连接','Connection needed'),configuration_invalid:t('连接配置待修正','Fix connection configuration'),login_required:t('需要登录原客户端','Sign in to original client'),account_changed:t('账号变化，请重新查询','Account changed; read again'),querying:t('查询中…','Querying…'),connecting:t('连接中…','Connecting…'),stale:t('上次读数，待刷新','Last reading; refresh needed'),offline:t('连接离线，保留上次读数','Offline; last reading retained'),query_failed:t('查询失败，保留上次读数','Query failed; last reading retained'),query_available:t('可查询，登录待核实','Ready to try; sign-in unconfirmed')})[a?.query.status]|| (p.route==='unsupported'?t('暂不支持自动查询','Automatic query unsupported'):t('选择后检测连接','Select to check connection'));
  };
  const button=(action,zh,en,extra='',primary=false)=>`<button type="button" data-flow="${action}" ${extra} ${primary?'class="primary"':''}>${t(zh,en)}</button>`;
  const sourceButton=(p,component)=>button('source','查看官方说明','Official instructions',`data-provider="${esc(p.provider)}" ${component?`data-component="${esc(component)}"`:''}`);

  function quickStart(list) {
    const visible = p => state.connectionPreferences?.platforms?.[p.provider]?.followed !== false;
    const relevant = list.filter(p=>{
      const row=tool(p.provider);
      return visible(p) && row && !(row.onBoard===false&&row.access?.reading.status==='zero'&&!row.userFollowed) && (row.userFollowed || row.access?.query.supported &&
        (row.queryReady || row.querying || row.access.discovery.evidence.some(c=>c.enabled && ['installed','configured','credential_reference','user_linked'].includes(c.evidence))));
    });
    const verified=p=>{
      const row=tool(p.provider);
      return row.followed && row.onBoard!==false && row.access.query.status==='ready' && ['available','zero'].includes(row.access.reading.status);
    };
    const ready=relevant.filter(verified), todo=relevant.filter(p=>!verified(p));
    const common=['codex','jimeng','xyq','kimi','minimax','runway','kling','suno'];
    const matches=p=>[p.name,p.nameEn,p.provider].join(' ').toLowerCase().includes(search.trim().toLowerCase());
    const add=search.trim()?list.filter(matches):common.map(id=>list.find(p=>p.provider===id)).filter(p=>p&&visible(p)&&!relevant.includes(p));
    const card=p=>{
      const id=p.provider, row=tool(id);
      let hint=row?label(p):t('查看接入方法','How to connect');
      if(!visible(p))hint=t('已隐藏 · 点击恢复','Hidden · Restore');
      else if(row?.querying)hint=t('正在读取…','Checking…');
      else if(row?.records?.some(r=>r.source==='manual')&&!row.queryReady)hint=t('已手动记录','Manual entry saved');
      else if(!row&&p.nativeOAuth)hint=t('在官网授权','Authorize on provider site');
      else if(!row&&id==='minimax')hint=t('使用 mmx 登录','Use mmx sign-in');
      else if(!row&&id==='kimi')hint=t('查看编程额度','Check coding quota');
      else if(!row&&['codex','xyq','jimeng'].includes(id))hint=t('可让 Agent 帮忙','Agent setup available');
      else if(p.route==='unsupported')hint=t('仅手动记录','Manual only');
      else if(row?.access.query.status==='component_missing')
        hint=id==='kimi'?t('查看官方额度','View official usage'):t('查看接入方法','How to connect');
      return `<button data-flow="pick" data-provider="${esc(id)}"><strong>${esc(title(p))}</strong><small>${esc(hint)}</small></button>`;
    };
    const section=(name,items)=>items.length?`<h3>${name}</h3><div class="quick-grid">${items.map(card).join('')}</div>`:'';
    return `<div class="quick-start">
      <p>${t('刻度只检查已知工具和连接位置，不扫描整块硬盘。登录由你在原平台确认。','Gauge checks known tools and connection locations without scanning your entire drive. Sign in with the provider yourself.')}</p>
      ${!search.trim()&&ready.length?`<div class="quick-ready"><strong>${t('已加入看板','On your overview')} · ${ready.length}</strong><span>${ready.map(p=>esc(title(p))).join(' · ')}</span></div>`:''}
      ${!search.trim()?section(t('继续接入','Finish connecting'),todo):''}
      <div class="flow-toolbar"><input type="search" data-flow-key="search" aria-label="${t('搜索平台','Search platforms')}" placeholder="${t('输入平台名称，如即梦、Kimi','Find a platform, e.g. Dreamina or Kimi')}" value="${esc(search)}">${button('catalog','全部平台','All platforms')}</div>
      ${section(search.trim()?t('搜索结果','Search results'):t('添加常用平台','Add a platform'),add)}
      ${search.trim()&&!add.length?`<p>${t('暂时找不到这个平台，可以手动记录额度。','No matching platform. You can record a balance manually.')}</p>${button('manual','手动记录','Record manually')}`:''}
    </div>`;
  }
  function simpleInstructions(p, current, route){
    const id=p.provider, data=`data-provider="${esc(id)}"`;
    const status=current?.access?.query.status;
    const retry=button('rescan','重新检测并读取','Check again',data,status!=='component_missing');
    const manualButton=button('manual','手动记录额度','Record manually',data);
    if(current?.querying)return `<p>${t('正在读取，完成后会自动更新。你可以先进入看板。','Checking now. You can open the overview while you wait.')}</p>`;
    if(status==='ready'&&['available','zero'].includes(current.access.reading.status))
      return `<p class="quick-ready">${esc(label(p))} · ${t('已加入看板，不用重复连接。','On your overview. No further setup required.')}</p>`;
    const native=current?.nativeConnection;
    if(current?.canRestorePrevious&&route!=='codex_quota'&&!native?.pending){
      return `<p>${t('这台电脑以前通过 Codex 查过该平台。可以先验证旧连接。仅为刻度读取额度，不改 Codex 全局开关。成功后记住这个选择，原独立授权保留。','Gauge previously read this platform through Codex. Check that connection without changing global Codex settings. On success, Gauge remembers this choice and keeps the separate authorization.')}</p>
        ${id==='tapnow'?`<p>${t('TapNow 使用 Codex 当前空间，接口不返回稳定的账号或团队编号。','TapNow uses the current Codex workspace. The service returns no stable account or team ID.')}</p>`:''}
        <div class="flow-query">${button('recover-previous','验证并恢复旧连接','Verify and restore',data,true)}${button('native-connect','改用官网授权','Authorize separately',data)}</div>`;
    }
    if(route==='native_mcp'&&native&&!native.selected&&!native.pending&&!native.error)
      return `<p>${t('在浏览器打开官方授权页，确认账号和权限后回到刻度。平台可能同时授予生成权限，刻度只查询账号与额度。授权在本机加密保存。','Confirm your account and permissions in the official browser page, then return here. Permissions may include generation. Gauge only checks your account and credits and encrypts authorization locally.')}</p>${button('native-connect','在官方页面连接','Connect on official page',data,true)}`;
    if(route==='kimi_desktop')return `<p>${t('已找到 Kimi Code 桌面版。请在桌面版登录并保持打开，刻度只查询账号与额度。','Kimi Code Desktop detected. Keep it open and signed in. Gauge checks the account and quota only.')}</p>${retry}`;
    if(['kimi','minimax'].includes(id)&&(route==='subscription_cli'||!current?.queryReady||status==='login_required'||status==='query_failed')){
      const name=id==='kimi'?'Kimi Code CLI':'MiniMax CLI (mmx)';
      const hint=id==='kimi'
        ?t('Windows 上请先打开并登录 Kimi Code 桌面版，再点重新检测。也支持已登录的 Kimi Code CLI。','On Windows, open Kimi Code Desktop, sign in and check again. A signed-in CLI also works.')
        :t('先在 MiniMax Code 左下角点账号，打开「用量」确认套餐。刻度暂不直读这个页面。需要自动查询时，可以让 Agent 帮你准备 MiniMax 官方工具 mmx。','Check your plan under Usage in the MiniMax Code account menu. Gauge cannot read this page directly. An agent can prepare the official mmx tool for automatic checks.');
      const action=id==='kimi'?button('source','打开 Kimi 控制台','Open Kimi console',data+' data-component="console"'):button('api','连接国际站订阅密钥','Use international Subscription Key',data);
      const local=route==='subscription_cli'&&current?.queryReady;
      return `<p>${local?esc(label(p))+' · '+name:hint}</p>
        <p>${t('需要帮助时，复制指令给电脑上的 Agent。请本人完成登录，回来点「重新检测并读取」。','Copy the instructions to a local agent if needed. Sign in yourself, then check again.')}</p>
        <div class="flow-query">${button('copy-setup','复制给 Agent 的指令','Copy agent instruction',data,!local)}${sourceButton(p,'cli')}${button('rescan','重新检测并读取','Check again',data,local)}</div>
        <div class="flow-query">${action}${manualButton}</div>`;
    }
    if(['codex','jimeng','xyq'].includes(id)){
      const missing=status==='component_missing';
      const text=missing?t('还没找到查询工具。把下面的指令发给电脑上的 Agent，按提示登录后回来点「重新检测并读取」。也可以按官方说明安装。','No compatible tool found. Give the instruction to your local agent, sign in and check again. You can also follow the official guide.')
        :status==='login_required'?t('已找到工具。请在原客户端登录，再回来读取。','Tool found. Sign in with the original client and check again.')
        :t('已找到查询工具，无需重装。请确认原客户端已登录并检查网络，再试一次。','Tool found. Check sign-in and network, then retry.');
      return `<p>${text}</p><div class="flow-query">${button('copy-setup','复制给 Agent 的指令','Copy agent instruction',data,missing)}${sourceButton(p)}${retry}</div>`;
    }

    if(route==='unsupported'||status==='unsupported')return `<p>${t('暂不支持自动读取，手动填写的额度会标明来源。','Automatic readings unavailable. Manual entries are labeled.')}</p>${manualButton}`;
    if(current?.queryReady && !current.nativeConnection?.pending)
      return `<p>${esc(label(p))} · ${t('请确认当前账号和网络后重试。','Check the account and network, then try again.')}</p><div class="flow-query">${retry}</div>`;
    return '';
  }
  function instructions(p){
    const current=tool(p.provider),a=current?.access,route=a?.query.route||p.route,native=current?.nativeConnection;
    const components=(a?.components.checks||p.components.map(id=>({id,ready:false}))).map(check=>{
      const c=state.connectionComponents?.find(c=>c.id===check.id);
      return `<li><div><strong>${esc(localized(c?.name)||check.id)}</strong><small>${check.ready?t('已检测到，无需重复安装','Detected; no reinstallation needed'):c?.bundled?t('刻度随附，按下面步骤启用','Bundled with Gauge; enable as described below'):t('另行安装，由本人按来源说明操作','Installed separately by you using the source instructions')}</small></div>${!check.ready&&c?.entry?sourceButton(p,check.id):!check.ready&&!c?.bundled?`<small>${t('公开安装入口尚未核实，请使用原有可信来源；可稍后处理。','Public installation source unverified. Use your existing trusted source, or continue later.')}</small>`:''}</li>`;
    }).join('');
    let how='';
    if(route==='codex_quota')how=`<p>${t('正在通过原 Codex 连接只读查询，不影响全局设置。隐藏平台后暂停此路径的定时查询。','Reading through the previous Codex connection without changing global settings. Hiding the platform pauses scheduled reads on this route.')}</p>`;
    else if(route==='kimi_desktop')how=`<p>${t('通过官方本机服务读取，不需要单独安装命令行工具。','Uses the official local service without a separate CLI.')}</p>`;
    else if(route==='subscription_cli')how=`<p>${t('使用官方工具的本机登录，只读查询，不需要 Agent Relay 或 Python。切换工具账号后请重新检测。','Read-only using local sign-in, without Agent Relay or Python. Check again after switching accounts.')}</p>`;
    else if(route==='native_mcp')how=`<p>${t('刻度可直接连接此平台的官方会员 MCP，无需安装 Codex、Relay 或 Python。','Gauge connects directly to this official subscription MCP, without Codex, Relay or Python.')}</p>`;
    else if(route==='api' && p.provider==='zai')how=button('api','连接编程套餐密钥','Connect Coding Plan key',`data-provider="zai"`,true);
    else if(route==='api')how=`<p>${t('使用这个平台已有的 API Key。验证只读查询成功后，由本机系统加密保存；免费额度可用，聊天会员不能代替 API 账户。无需 Codex、Relay 或 Python。','Use an existing API key for this platform. After a successful read-only query, the local system encrypts it. Free API allowances work; chat membership is separate. No Codex, Relay or Python required.')}</p>${button('api','连接已有 API Key','Connect existing API key',`data-provider="${p.provider}"`,true)}`;
    else if(route==='browser')how=`<p>${t('使用刻度随附的浏览器组件，由本人安装、配对并授权网站。平台登录留在原浏览器。网页读数的账号归属仍待核实。','Use the bundled Gauge browser extension. Install, pair and grant site access yourself; sign-in stays in the original browser. Page reading identity remains unverified.')}</p>${button('browser','打开网页连接步骤','Open page connection steps',`data-provider="${p.provider}"`,true)}`;
    else if(route==='codex_mcp'){
      how=`<p>${t('平台的 MCP 服务运行在远端。当前刻度通过本机 Codex CLI 读取，仍需安装 Codex CLI；不用安装本地平台服务器。在原 Codex 中连接此平台并亲自确认官方授权，再回来重新检测。','The provider hosts its MCP service remotely. Gauge currently reads it through local Codex CLI, which is still required; no local provider server is needed. Connect this provider in the original Codex client, approve official authorization yourself, then rescan here.')}</p>`;
      if(['runway','recraft','suno'].includes(p.provider)&&p.endpoint){
        const configured=a?.query.status!=='connection_required'&&a?.components.ready;
        how+=`<details><summary>${t('在原 Codex CLI 中手动操作','Manual steps in the original Codex CLI')}</summary><p>${t('已有正确连接时保留原配置；名称使用你配置的服务器名称。以下仅展示命令，不会执行。','Keep a correct existing connection; use its configured server name. These commands are shown for you to run, never executed here.')}</p><pre>${!configured?esc(`codex mcp add ${p.provider} --url ${p.endpoint}`)+'\n':''}${esc(`codex mcp login ${p.provider}`)}</pre></details>`;
      }else how+=`<p>${t('此路径沿用原有适配；公开安装方法尚未核实，不提供一键配置。','This path uses the existing adapter; public setup instructions are unverified, so no one-click configuration is offered.')}</p>`;
    }else if(route==='relay')how=`<p>${t('此处查编程订阅，仍依赖单独的 Agent Relay 插件、Python 与刻度随附只读桥接。先从原有可信来源安装完整 Relay，在原编程客户端登录，再启用 Codex 的 Relay 插件。仅有 Skill 或缓存不够。公开 Relay 安装入口尚未核实，可以稍后处理。','This reads coding subscriptions through a separate Agent Relay plugin, Python and the bundled Gauge read bridge. Use your trusted source for the complete Relay, sign in to the original coding client, and enable its Codex Relay plugin. A Skill or cache is insufficient. A public Relay installer is unverified; setup can wait.')}</p>`;
    else if(route==='codex')how=`<p>${t('在原 Codex CLI 登录你使用的 ChatGPT 账号，返回这里重新检测并读取原仪表额度。API Key 账号和编程订阅分别计量。','Sign in to your ChatGPT account in the original Codex CLI, then rescan and read the original badge quota here. API key accounts and coding subscriptions are billed separately.')}</p><details><summary>${t('手动登录命令','Manual sign-in command')}</summary><pre>codex login</pre></details>`;
    else if(route==='cli')how=`<p>${t('按官方来源安装上方原生客户端，在原客户端中登录目标账号或团队，再返回刻度重新检测。刻度使用该客户端当前账号，查询不会生成内容。','Install the native client above from its official source, sign in to the intended account or team in that client, then rescan here. Gauge reads its current account without generating content.')}</p>`;
    else if(route==='workrally_desktop')how=`<p>${t('打开 WorkRally 桌面客户端并让界面上的「积分余额」或「企业余额 / 账户余额」可见，刻度会自动只读真实余额；不读取成员配额上限，也不访问 Cookie。客户端关闭后保留上次读数。','Open the WorkRally desktop client with its visible credit balance or enterprise/account balance card. Gauge reads the real displayed balance without using member quota caps or cookies, keeping the last reading when closed.')}</p>`;
    else how=`<p>${t('当前版本尚无自动额度读取器，可以保留本人记录并稍后连接；选择会员不会新增读取能力。','This version has no automatic quota reader. Keep manual records and connect later; choosing membership adds no reader.')}</p>`;
    if(p.nativeSubscriptionKey)how+=`<p>${t('用本人 MiniMax 国际站 Subscription Key 直接读取通用订阅周期额度，无需 Codex、Relay 或 Python。按量 API Key、国内站和视频权益分别处理。已有 Relay 查询可以继续使用；直接连接成功后优先使用这里的密钥，失败不会切换账号。','Read general subscription windows with your MiniMax international Subscription Key, without Codex, Relay or Python. Pay-as-you-go keys, China region and video entitlements are separate. Existing Relay reads remain available; after direct connection succeeds, this key takes priority and failures never switch accounts.')}</p>${button('api','连接 Subscription Key','Connect Subscription Key',`data-provider="${p.provider}"`,true)}${route==='subscription_api'?button('subscription-legacy','改用原 Relay 连接','Use original Relay connection',`data-provider="${p.provider}"`):''}`;
    if(native&&route==='codex_quota'&&!native.pending){
      how+=button('native-connect','改用官网授权','Authorize separately',`data-provider="${p.provider}"`);
    }else if(native){
      const error=({authorization_cancelled:t('已取消，可重新连接。','Cancelled. You can reconnect.'),authorization_denied:t('授权未同意，原连接保留。','Authorization declined; previous connection retained.'),permission_denied:t('授权权限不足，请重新连接或使用原客户端。','Insufficient permission. Reconnect or use the original client.'),timeout:t('连接超时，请重试。','Connection timed out. Retry.'),login_required:t('授权已失效，请重新连接。','Authorization expired. Reconnect.'),credential_storage_failed:t('本机系统加密不可用，尚未保存连接。','Local system encryption unavailable; connection not saved.'),invalid_response:t('官方服务响应未通过核对，请稍后重试。','Official service response could not be verified. Retry later.'),query_failed:t('连接未完成，请检查网络后重试。','Connection incomplete. Check the network and retry.')})[native.error]||'';
      how+=`<section><h3>${t('刻度直接连接','Connect directly with Gauge')}</h3><p>${t('由系统浏览器打开官方授权页，账号与权限由你亲自确认。平台可能授予包含生成的较宽权限；刻度仅调用账户与额度查询。授权只在本机系统加密保存。','The system browser opens the official authorization page. Confirm the account and permissions yourself. The provider may grant broader permissions including generation; Gauge only calls account and quota tools. Authorization is encrypted locally.')}</p><p>${native.pending?t('请在 10 分钟内完成授权。如果网页出现「打开 Codex Gauge」，请点击返回。等刻度读到额度后再关闭。','Finish within 10 minutes. If shown, choose Open Codex Gauge and wait for the quota to appear here.'):native.connected?t('已保存独立连接，实际可用情况以查询为准。','Independent connection saved; queries confirm availability.'):native.selected?t('独立连接已断开，不会自动切换原客户端账号。','Independent connection disconnected; the original client account is not used automatically.'):t('可保留原客户端路径，或在此建立独立授权。','Keep the original client route, or authorize a separate connection here.')}</p><p class="error" role="status">${esc(error)}</p><div class="flow-query">${native.pending?button('native-cancel','取消本次授权','Cancel authorization',`data-provider="${p.provider}"`):button('native-connect',native.connected?'重新授权 / 切换账号':'在官方页面连接',native.connected?'Reauthorize / switch account':'Connect on official page',`data-provider="${p.provider}"`,true)}${native.selected&&!native.pending?button('native-disconnect','断开本机连接','Disconnect locally',`data-provider="${p.provider}"`)+button('native-legacy','改用原 Codex 连接','Use original Codex connection',`data-provider="${p.provider}"`):''}</div></section>`;
    }
    if(p.cliGuide){
      const data=`data-provider="${esc(p.provider)}"`;
      if(!['subscription_cli','kimi_desktop'].includes(route))how+=button('subscription-cli','改用本机登录','Use local sign-in',data);
      if(['subscription_cli','kimi_desktop'].includes(route))how+=button('subscription-legacy','改用原 Relay 连接','Use legacy Relay',data);
    }
    const simple=simpleInstructions(p,current,route);
    const heading=`<h3>${esc(title(p))}</h3>`;
    const full=`<div class="flow-instructions"><h3>${t('连接准备','Connection preparation')}</h3>${components?`<ul class="flow-components">${components}</ul>`:''}${how}<p class="flow-limits">${esc(localized(p.limits)||'')}</p>${p.entry&&p.evidence!=='adapter_contract'?sourceButton(p):''}${p.entry&&p.evidence==='adapter_contract'?`<p>${t('平台主页不是已核实的安装入口。','The provider home page is not a verified installation source.')}</p>`:''}<div class="flow-query">${button('rescan','我已准备好，重新检测','Ready; rescan')}${button('query','读取此平台额度','Read this platform quota',`data-provider="${esc(p.provider)}" ${!current?.queryReady||current?.querying||native?.pending?'disabled':''}`,true)}</div><p>${t('未读取、失败或离线都不是零余额；登录状态以实际查询为准。','Unread, failed or offline never means zero. Actual queries verify sign-in.')}</p></div>`;
    return heading+(simple?`${simple}<details class="flow-more" ${expanded?'open':''}><summary>${t('连接详情与其他方式','Details and other options')}</summary>${full}</details>`:full);
  }
  function render(){
    if(!dialog.open||pending||composing)return;
    expanded=dialog.querySelector('.flow-more')?.open||false;
    const focus=document.activeElement,identity=focus?.dataset?.flowKey,control=focus?.dataset?.flow?Object.fromEntries(['flow','provider','component','step'].filter(k=>focus.dataset[k]).map(k=>[k,focus.dataset[k]])):null,selection=focus?.selectionStart,scroll=dialog.querySelector('.flow-content')?.scrollTop||0;
    const list=entries(),chosen=list.filter(p=>selected(p.provider));
    if(!chosen.some(p=>p.provider===active))active=chosen[0]?.provider||null;
    const found=list.filter(p=>tool(p.provider)?.access?.discovery.found).length;
    const shown=list.filter(p=>(mode!=='chosen'||selected(p.provider))&&(mode!=='found'||tool(p.provider)?.access?.discovery.found)&&(!search||[p.name,p.nameEn,p.provider].join(' ').toLowerCase().includes(search.toLowerCase()))).sort((a,b)=>Number(!!tool(b.provider)?.access?.discovery.found)-Number(!!tool(a.provider)?.access?.discovery.found));
    const quick=step==='choose'&&mode==='quick';
    const heading=quick?t('连接你的 AI 平台','Connect your AI tools'):step==='choose'?t('管理平台','Manage platforms'):step==='connect'?t('连接平台','Connect a platform'):t('会员备注（可选）','Membership notes (optional)');
    const body=quick?quickStart(list):step==='choose'?
      `<p>${t('有可用额度或恢复时间的平台自动进入看板，未接通的平台留在这里。发现不代表已登录，选择不会安装或购买。','Active balances and resets appear on the overview. Pending connections stay here. Discovery does not prove sign-in. Selecting never installs or purchases anything.')}</p><div class="flow-toolbar"><input type="search" data-flow-key="search" aria-label="${t('搜索平台','Search platforms')}" placeholder="${t('搜索平台','Search platforms')}" value="${esc(search)}"><select data-flow-key="mode" aria-label="${t('平台范围','Platform list')}">${[['all',t('平台目录','Catalog')],['found',t('本机发现','Discovered')+' · '+found],['chosen',t('已关注','Followed')+' · '+chosen.length]].map(([id,name])=>`<option value="${id}" ${mode===id?'selected':''}>${name}</option>`).join('')}</select>${button('hide-inactive','隐藏无会员/未连','Hide inactive')}</div><div class="flow-catalog">${shown.map(p=>`<label class="flow-choice ${selected(p.provider)?'chosen':''}"><input type="checkbox" data-flow-key="follow-${esc(p.provider)}" data-follow="${esc(p.provider)}" ${selected(p.provider)?'checked':''}><span><strong>${esc(title(p))}</strong><small>${tool(p.provider)?.access?.discovery.found?t('本机已发现 · ','Discovered · '):''}${p.route==='unsupported'?t('本人记录 · 无自动读取','Manual records · No automatic reader'):esc(label(p))}</small></span></label>`).join('')||`<div class="blank">${t('没有匹配的平台，可调整筛选。','No matches. Change the filter.')}</div>`}</div><p>${t('取消关注只隐藏看板，不删除账号、日期、提醒或连接；仍按原设置刷新。随时可在此恢复。','Unfollowing only hides overview rows. Accounts, dates, reminders and connections are kept; existing refresh settings continue. Restore here anytime.')}</p>`:step==='connect'?
      `<div class="flow-connected"><div class="flow-platforms">${chosen.map(p=>`<button data-flow="platform" data-provider="${esc(p.provider)}" aria-pressed="${active===p.provider}"><strong>${esc(title(p))}</strong><small>${esc(label(p))}</small></button>`).join('')}</div><div>${active?instructions(list.find(p=>p.provider===active)):`<div class="blank">${t('还没有关注平台。可返回选择，也可先进入空白看板。','No followed platforms yet. Choose some, or open an empty overview.')}</div>`}</div></div>`:
      `<p>${t('全部可跳过。这里仅保存本人填写，不核实套餐、不生成余额、不确认权益；免费账号也能使用已支持的查询。','Everything is optional. These are user-entered notes, not verified plans, balances or entitlements. Free accounts can use supported readers too.')}</p><div class="flow-memberships">${chosen.map(p=>`<label><span><strong>${esc(title(p))}</strong><small>${esc(localized(p.limits)||'')}</small></span><select data-membership="${esc(p.provider)}" data-flow-key="member-${esc(p.provider)}" aria-label="${esc(title(p)+' '+t('本人会员备注','user membership note'))}">${[['unknown',t('不填 / 尚不清楚','Skip / unsure')],['free',t('免费账号','Free account')],['paid',t('付费订阅','Paid subscription')],['api',t('API 账户','API account')]].map(([id,name])=>`<option value="${id}" ${(tool(p.provider)?.membershipInput||'unknown')===id?'selected':''}>${name}</option>`).join('')}</select></label>`).join('')}</div><p class="notice">${t('API、编程订阅、创作会员可能是不同账户。会员续费日不是积分到账或到期证明。已保存日期与提醒继续沿用，可在平台详情中修改。','API, coding subscriptions and creative memberships may belong to different accounts. Billing renewal does not prove a credit grant or expiry. Saved dates and reminders remain editable in platform details.')}</p>`;
    dialog.innerHTML=`<div class="setup-heading"><div><span class="setup-eyebrow">${state.onboardingCompleted?t('平台管理','PLATFORMS'):t('首次使用 · 进度自动保存','WELCOME · PROGRESS SAVED')}</span><h2 id="connections-title">${heading}</h2></div>${button('language',document.documentElement.lang==='en'?'中文':'EN',document.documentElement.lang==='en'?'中文':'EN','data-flow-key="language"')}</div>
      <div class="flow-content">${body}</div>
      <div role="status" id="flow-error" class="${error?'error':'flow-feedback'}">${esc(error||feedback)}</div>
      <div class="dialog-actions">
        ${button('later',state.onboardingCompleted?'关闭':'稍后继续',state.onboardingCompleted?'Close':'Continue later')}
        ${quick?button('rescan','重新检测','Rescan'):button('back',step==='membership'?'返回连接':'返回',step==='membership'?'Connections':'Back')}
        ${!quick&&step!=='membership'&&chosen.length?button('next',step==='choose'?'查看连接':'会员备注（可选）',step==='choose'?'Connections':'Optional notes'):''}
        ${button('done','进入看板','Open overview','',true)}
      </div>`;
    const pane=dialog.querySelector('.flow-content');pane.scrollTop=scroll;
    if(!identity&&control){Array.from(dialog.querySelectorAll('[data-flow]')).find(e=>Object.entries(control).every(([k,v])=>e.dataset[k]===v))?.focus();}
    if(identity){const e=dialog.querySelector(`[data-flow-key="${CSS.escape(identity)}"]`);e?.focus();if(typeof selection==='number'&&e?.type==='search')e.setSelectionRange(selection,selection);}
  }
  async function perform(name,value){
    if(pending)return false;error='';feedback='';pending=true;dialog.querySelectorAll('button,input,select').forEach(b=>b.disabled=true);
    try{const result=await api.action(name,value);if(result?.ok===false)throw Error();state=await api.state();return true;}
    catch{pending=false;render();error=t('操作未完成，原记录仍保留。检查连接或本地存储后重试。','Could not complete; previous records are kept. Check connection or local storage and retry.');dialog.querySelector('#flow-error').textContent=error;return false;}
    finally{pending=false;}
  }
  function resetPane(){
    dialog.querySelector('.flow-more')?.removeAttribute('open');
    render();
    dialog.querySelector('.flow-content').scrollTop=0;
    dialog.querySelector('[data-flow-key=search],.flow-connected>div:last-child>button,.flow-connected>div:last-child>.flow-query button:not(:disabled),[data-flow=done]')?.focus({preventScroll:true});
  }
  async function move(next){if(await perform('connection-preferences',{step:next,activeProvider:active})){step=next;resetPane();}}
  let composing=false;
  dialog.addEventListener('close',()=>{composing=false;});
  dialog.addEventListener('compositionstart',()=>{composing=true;});
  dialog.addEventListener('compositionend',e=>{composing=false;if(e.target.dataset.flowKey==='search'){search=e.target.value;render();}});
  dialog.addEventListener('input',e=>{if(!composing&&e.target.dataset.flowKey==='search'){search=e.target.value;render();}});
  dialog.addEventListener('change',async e=>{
    const el=e.target;
    if(el.dataset.flowKey==='mode'){mode=el.value;render();return;}
    if(el.dataset.follow){await perform('connection-preferences',{provider:el.dataset.follow,followed:el.checked});render();}
    if(el.dataset.membership){await perform('connection-preferences',{provider:el.dataset.membership,membership:el.value});render();}
  });
  dialog.addEventListener('cancel',e=>{e.preventDefault();if(!pending)dialog.close();});
  dialog.addEventListener('click',async e=>{
    const b=e.target.closest('[data-flow]');if(!b||pending)return;
    const a=b.dataset.flow,p=b.dataset.provider;
    if(a==='later'){dialog.close();return;}
    if(a==='catalog'){mode='all';feedback='';resetPane();return;}
    if(a==='pick'){
      if(await perform('connection-preferences',{provider:p,followed:true,activeProvider:p,step:'connect'})){
        active=p;step='connect';search='';resetPane();
      }
      return;
    }
    if(a==='manual'){manual(p,search.trim());return;}
    if(a==='copy-setup'){
      if(await perform('copy-setup',{provider:p}))feedback=t('已复制。粘贴到电脑上的 Agent，按提示登录后回来重新检测。','Copied. Paste into a local agent, sign in as directed and check again.');
      render();return;
    }
    if(a==='rescan'){
      const id=step==='connect'?active:undefined;
      if(await perform('detect-connections',{provider:id})){
        feedback=id&&!tool(id)?.queryReady?t('暂时无法自动读取，请按上面的提示操作。','Not ready yet. Follow the steps above.')
          :!id&&!state.enabled?t('检测完成，自动刷新已暂停。','Scan complete. Automatic refresh is paused.')
          :t('检测完成。可用连接的查询结果会自动更新。','Scan complete. Readings will update automatically.');
      }
      render();return;
    }
    if(a==='next')return move(step==='choose'?'connect':'membership');
    if(a==='back'){if(step==='choose'){mode='quick';search='';}return move(step==='membership'?'connect':'choose');}
    if(a==='platform'){if(await perform('connection-preferences',{activeProvider:p})){active=p;resetPane();}return;}
    if(a==='done'){if(await perform('onboarding-complete')){dialog.close();overview();}else render();return;}
    if(a==='api'){connect(p);return;}
    if(a==='browser'){browser(state,p);return;}
    if(a==='recover-previous'){
      if(await perform('recover-previous',{provider:p}))feedback=t('旧连接已恢复，已读到额度。','Previous connection verified. Quota received.');
      else error=t('原连接未通过核对，现有记录已保留。请检查原客户端登录或使用官网授权。','Could not verify the original connection. Records retained. Check sign-in or authorize separately.');
      render();return;
    }
    if(a==='subscription-legacy'||a==='subscription-cli'){
      if(await perform('subscription-route',{provider:p,route:a==='subscription-cli'?'cli':'relay'}))await perform('detect-connections',{provider:p});
      render();return;
    }
    if(a==='hide-inactive'){
      const hideProviders=entries().filter(item=>{
        const cur=tool(item.provider);
        const ready=cur?.access?.query?.status==='ready'||cur?.records?.some(r=>r.source==='manual');
        return !ready&&(cur?.membershipInput==='free'||item.route==='unsupported'||cur?.access?.query?.status==='unsupported'||!cur?.records?.length);
      }).map(item=>item.provider);
      await perform('connection-preferences',{defaultFollow:false,hideProviders});render();return;
    }
    if(a.startsWith('native-')){await perform('native-connection',{provider:p,action:a.slice(7)});render();return;}
    await perform(a==='source'?'connection-source':a==='query'?'refresh':a==='language'?'language':'rescan',a==='source'?{provider:p,component:b.dataset.component}:a==='query'?{provider:p}:a==='language'?{language:document.documentElement.lang==='en'?'zh-CN':'en'}:undefined);render();
  });
  function openGuide(provider){opened=true;search='';mode='quick';error='';feedback='';step=provider?'connect':state.onboardingCompleted?'choose':state.connectionPreferences?.step||'choose';active=provider||state.connectionPreferences?.activeProvider;if(!dialog.open)dialog.showModal();resetPane();}
  return{update(next){state=next;if(!opened&&next.onboardingCompleted===false)openGuide();else render();},openGuide};
}};