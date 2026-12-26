'use strict';
// Describes existing adapters; discovery never installs, authenticates or queries.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { providers, findExecutable, findPippitBinary, entriesToml } = require('./catalog.cjs');
const { findCli } = require('./cli.cjs');
const { configuredKey } = require('./credit-credentials.cjs');
const { fresh } = require('./credit-model.cjs');

const checkedOn = '2026-11-03';
const text = (zh, en) => ({ zh, en });
const profiles = {};
function define(ids, connection) { for (const id of ids) profiles[id] = { provider: id, os: ['win32', 'darwin'], checkedOn, ...connection }; }
define(['codex'], { route: 'codex', quotaKind: 'coding_subscription', components: ['codex_cli'], auth: 'original_client', entry: 'https://developers.openai.com/codex/cli/', sources: ['https://developers.openai.com/codex/app-server/'], limits: text('沿用原仪表的本机账号与周期额度；API Key 不代表订阅额度。', 'Uses the original badge account and coding windows; an API key is not a subscription quota.') });
define(['xyq'], { route: 'cli', quotaKind: 'account_credits', components: ['pippit_cli'], auth: 'original_client', entry: 'https://github.com/Pippit-dev/cli', sources: ['https://github.com/Pippit-dev/cli'], limits: text('读取 CLI 当前个人或团队空间的有效积分；接口未提供到期日期。', 'Reads effective credits in the CLI current personal/team space; this response provides no expiry.') });
define(['jimeng'], { route: 'cli', quotaKind: 'account_credits', components: ['dreamina_cli'], auth: 'original_client', entry: 'https://jimeng.jianying.com/tutorials/canvas-cli', sources: ['https://dreamina.capcut.com/tools/dreamina-cli'], limits: text('读取现有 Dreamina CLI 账户；地区与账号权益由原客户端确定。', 'Reads the existing Dreamina CLI account; region and entitlement belong to that client.') });
define(['workrally'], { route: 'workrally_desktop', os: ['win32'], quotaKind: 'account_credits', components: ['workrally_desktop'], auth: 'original_client', remote: false, checkedOn: '2026-12-11', entry: 'https://workrally.qq.com/', sources: ['https://workrally.qq.com/'], limits: text('打开 WorkRally 桌面客户端（账号菜单「积分余额」或消费概览「企业余额/账户余额」可见）时只读当前显示的真实积分余额；不读取企业成员配额上限，不访问 Cookie，关闭客户端后保留上次读数。', 'Reads the visible credit balance from the open WorkRally desktop client (account menu balance or overview balance card); does not use member quota caps or cookies, and keeps the last reading when closed.') });
define(['lovart', 'suno', 'runway', 'recraft'], { route: 'codex_mcp', quotaKind: 'account_credits', components: ['codex_cli'], auth: 'original_client', remote: true });
Object.assign(profiles.lovart, { entry: 'https://www.lovart.ai/', sources: ['https://www.lovart.ai/statement/lovart-subscribe-faq'], evidence: 'adapter_contract', limits: text('已有 Codex lovart MCP 的 get_credits；账号身份与日期未返回。公开安装文档尚未核实，不能据此自动配置。', 'Existing Codex lovart MCP get_credits; identity and dates are absent. Public installation instructions remain unverified; do not auto-configure from this entry.') });
Object.assign(profiles.suno, { entry: 'https://suno.com/mcp', endpoint: 'https://api.suno.com/mcp', sources: ['https://help.suno.com/en/articles/14486145'], limits: text('歌曲与下载积分分开；公开 handle 不作为稳定账号身份；续费日不是积分发放证明。', 'Song/download credits are separate; public handles are not stable identity; billing renewal is not a grant receipt.') });
Object.assign(profiles.runway, { entry: 'https://help.runwayml.com/hc/en-us/articles/51931843164691-Connecting-to-Runway-MCP', endpoint: 'https://mcp.runwayml.com/mcp', sources: ['https://help.runwayml.com/hc/en-us/articles/51931843164691-Connecting-to-Runway-MCP'], limits: text('官方会员 MCP 当前团队积分，区别于 Runway Developer API 账户。', 'Official member MCP credits for the current team, separate from a Runway Developer API account.') });
Object.assign(profiles.recraft, { entry: 'https://www.recraft.ai/docs/mcp-reference/remote-server', endpoint: 'https://mcp.recraft.ai/mcp', sources: ['https://www.recraft.ai/docs/mcp-reference/remote-server'], limits: text('官方会员 MCP 当前个人空间；本地 API MCP 的计费额度不适用此适配。', 'Official member MCP current personal space; local API MCP billing units do not use this adapter.') });
define(['kling'], { route: 'kling', quotaKind: 'personal_paid_credits', components: ['codex_cli'], auth: 'original_client', remote: true, endpoint: 'https://klingai.com/mcp', endpointEvidence: 'existing_adapter', entry: null, sources: ['https://kling.ai/app/mcp/guide'], limits: text('优先原 Codex 中国站 MCP，否则原可灵中国站 CLI；只读个人空间付费灵感值。官方全球站说明不能替代中国站安装来源（本次未核实），两站不可互换；赠送和团队权益不在此范围。', 'Prefers existing Codex China MCP, otherwise existing Kling China CLI; reads personal paid credits. Official global guidance does not verify China installation instructions (unverified here); endpoints are not interchangeable. Bonus/team entitlements are outside this scope.') });
define(['zai'], { route: 'api', quotaKind: 'coding_subscription', components: [], auth: 'api_key', remote: true, checkedOn: '2026-11-21', entry: 'https://bigmodel.cn/usercenter/proj-mgmt/apikeys', sources: ['https://docs.bigmodel.cn/cn/coding-plan/extension/coding-tool-helper'], limits: text('使用本人填写的智谱中国站个人编程套餐 API Key 查询剩余额度与重置时间。', 'Use your personal BigModel China Coding Plan API key to read remaining quota and reset times.') });
define(['kimi', 'minimax'], { route: 'relay', quotaKind: 'coding_subscription', components: ['agent_relay', 'python', 'relay_bridge'], auth: 'original_client', entry: null, sources: [], evidence: 'adapter_contract', limits: text('依赖另外安装的 Agent Relay 只读桥接与 Python；缓存名称不足以证明组件完整。编程订阅不等于视频、通用 API 或本人填写的会员记录。', 'Requires separately installed Agent Relay read bridge and Python; a cache name alone is insufficient. Coding subscription is separate from video, general API and user-entered membership.') });
profiles.kimi={...profiles.kimi,cliGuide:'https://moonshotai.github.io/kimi-code/zh/',consoleUrl:'https://www.kimi.com/code/console'};
profiles.minimax={...profiles.minimax,entry:'https://platform.minimax.io/subscribe/token-plan',sources:['https://platform.minimax.io/subscribe/token-plan'],evidence:'official',nativeSubscriptionKey:true,limits:text('可直接填写本人 MiniMax 国际站 Subscription Key，查询通用订阅周期额度，无需 Codex、Relay 或 Python；原 Relay 路径保留。普通按量 API Key、国内站、视频权益与 MiniMax Code 登录不可混用。','Enter your MiniMax international Subscription Key to read general subscription windows without Codex, Relay or Python. Existing Relay remains available. Pay-as-you-go keys, China region, video entitlement and MiniMax Code sign-in are separate.')};
define(['deepseek', 'firecrawl', 'tavily'], { route: 'api', quotaKind: 'api_balance', components: [], auth: 'api_key', remote: true });
Object.assign(profiles.deepseek, { entry: 'https://platform.deepseek.com/', sources: ['https://api-docs.deepseek.com/api/get-user-balance'], limits: text('API 赠金与充值余额分开；不是聊天会员。Windows 私有 DPAPI 后备需要 PowerShell。', 'API grant and purchased balances are separate from chat membership. Windows private DPAPI fallback requires PowerShell.') });
Object.assign(profiles.firecrawl, { entry: 'https://www.firecrawl.dev/app', sources: ['https://docs.firecrawl.dev/api-reference/endpoint/credit-usage'], limits: text('对应 API Key 的团队积分；账期结束不自动当作积分到期。Windows 私有 DPAPI 后备需要 PowerShell。', 'Team credits for the API key; billing-period end is not automatically expiry. Windows private DPAPI fallback requires PowerShell.') });
Object.assign(profiles.tavily, { entry: 'https://app.tavily.com/', sources: ['https://docs.tavily.com/documentation/api-reference/endpoint/usage'], limits: text('API 套餐剩余积分，与按量付费分开。', 'Remaining API plan credits, separate from pay-as-you-go.') });
define(['tapnow', 'ideogram', 'capcut-hub'], { route: 'browser', quotaKind: 'visible_page_credits', components: ['browser_extension'], auth: 'original_browser', remote: false, evidence: 'adapter_contract', sources: [], limits: text('需本人安装并配对刻度浏览器组件；只读已授权可见余额，网页身份始终待核实。官方 MCP 可见不等于有可用余额接口。', 'Requires the user-installed paired Gauge browser extension; reads authorized visible credits with unverified identity. MCP availability does not establish a balance method.') });
profiles.tapnow={...profiles.tapnow,checkedOn:'2026-11-16',route:'tapnow',auth:'original_client',quotaKind:'account_credits',components:['codex_cli'],remote:true,entry:'https://docs.tapnow.ai/en/docs/mcp/add-a-custom-connector',endpoint:'https://mcp.tapnow.ai/api/agent-gateway/mcp/general/mcp',sources:['https://docs.tapnow.ai/en/docs/mcp/add-a-custom-connector'],limits:text('优先原Codex官方MCP的可支配Tapies，计入成员使用上限；网页连接作为后备。接口没有稳定账号/团队ID或积分批次到期日，套餐账期不是积分到期。','Prefers spendable Tapies from the existing official Codex MCP, including member limits, with optional page fallback. No stable account/team ID or credit-batch expiry is returned; plan billing dates are not credit expiry.')};
profiles.ideogram.entry = 'https://ideogram.ai/';
profiles['capcut-hub'].entry = 'https://www.jianying.com/ai-design';
define(['kimi-subscription','minimax-subscription'], { route: 'unsupported', quotaKind: 'membership_record', components: [], os: [], auth: 'unknown', entry: null, sources: [], evidence: 'adapter_inventory', limits: text('本人会员与日期记录；不证明登录、可用余额或编程/API 权益。', 'User membership/date record; does not establish sign-in, balance or coding/API entitlement.') });
profiles['openai-api'] = { ...profileFor('unconfigured-api'), provider: 'openai-api', quotaKind: 'api_balance', entry: 'https://platform.openai.com/' };
for(const id of ['runway','recraft','suno','kling','tapnow'])profiles[id].nativeOAuth=true;

profiles.minimax.limits=text('优先沿用已选的订阅密钥或连接。mmx 读取本机当前登录的套餐，不返回稳定账号标识。','An existing selected connection takes priority. mmx reports the local plan without a stable account identifier.');
profiles.minimax.cliGuide='https://github.com/MiniMax-AI/cli';
profiles.kimi.limits=text('Windows 可直接读取已打开的 Kimi Code 桌面版，也支持已登录的 Kimi Code CLI。','Use the open Kimi Code desktop app on Windows or the signed-in CLI.');
for(const id of ['kimi','minimax']){
  profiles[id].sources.push(profiles[id].cliGuide);
  profiles[id].checkedOn='2026-12-26';
}

function profileFor(id) {
  return Object.hasOwn(profiles,id) ? profiles[id] : { provider: id, route: 'unsupported', quotaKind: 'unverified', components: [], os: [], checkedOn, entry: null, sources: [], evidence: 'adapter_inventory', auth: 'unknown', limits: text('当前版本没有自动额度适配；Skill、插件、本人会员或日期记录均不是账户权益实查。', 'No automatic quota adapter in this version; Skills, plugins and user membership/date records are not verified account entitlements.') };
}
function connectionCatalog() { return Object.keys(providers).map(profileFor); }
function componentCatalog() {
  return [
    ['codex_cli', 'Codex CLI', 'Codex CLI', 'https://developers.openai.com/codex/cli/', false],
    ['pippit_cli', '小云雀原生 CLI', 'Pippit native CLI', 'https://github.com/Pippit-dev/cli', false],
    ['dreamina_cli', '即梦画布 CLI', 'Dreamina native CLI', 'https://jimeng.jianying.com/tutorials/canvas-cli', false],
    ['workrally_desktop', 'WorkRally 桌面客户端', 'WorkRally desktop client', 'https://workrally.qq.com/', false],
    ['kling_cli', '可灵中国站 CLI', 'Kling China CLI', null, false],
    ['kimi_desktop','Kimi Code 桌面版','Kimi Code Desktop',profiles.kimi.cliGuide,false],
    ['kimi_cli','Kimi Code 命令行工具','Kimi Code CLI',profiles.kimi.cliGuide,false],
    ['mmx_cli','MiniMax 官方命令行工具 mmx','MiniMax CLI (mmx)',profiles.minimax.cliGuide,false],
    ['agent_relay', 'Agent Relay 配套插件', 'Agent Relay companion plugin', null, false],
    ['python', 'Python', 'Python', 'https://www.python.org/downloads/', false],
    ['powershell', 'PowerShell', 'PowerShell', 'https://learn.microsoft.com/powershell/scripting/install/installing-powershell', false],
    ['relay_bridge', '刻度 Relay 只读桥接', 'Gauge Relay read bridge', null, true],
    ['browser_extension', '刻度浏览器组件', 'Gauge browser extension', null, true],
  ].map(([id, zh, en, entry, bundled]) => ({ id, name: text(zh, en), entry, bundled, checkedOn }));
}
function connectionSource(provider,component){
  if(!Object.hasOwn(providers,provider))return null;
  const p=profileFor(provider);
  if(component==null)return p.entry||null;
  if(component==='cli')return p.cliGuide||null;
  if(component==='console')return p.consoleUrl||null;
  const allowed=[...p.components,...(p.route==='kling'?['kling_cli']:[]),...(p.route==='tapnow'?['browser_extension']:[]),...(p.route==='api'?['powershell']:[])];
  return allowed.includes(component)?componentCatalog().find(c=>c.id===component)?.entry||null:null;
}
function file(p) { try { return fs.statSync(p).isFile(); } catch { return false; } }
function native(p) { return !!p && !/\.(cmd|bat|ps1)$/i.test(p); }
function relayInstallation({ home = os.homedir() } = {}) {
  const root = path.join(home, '.codex', 'plugins', 'cache', 'personal', 'agent-relay');
  try {
    for (const v of fs.readdirSync(root).sort((a,b) => b.localeCompare(a, undefined, { numeric: true }))) {
      const candidate = path.join(root, v);
      try {
        if (JSON.parse(fs.readFileSync(path.join(candidate, '.codex-plugin', 'plugin.json'), 'utf8')).name === 'agent-relay' && ['quota.py', 'kimi.py', 'kimi_runtime.py'].every(n => file(path.join(candidate, 'relay', n)))) return candidate;
      } catch { }
    }
  } catch { }
  return null;
}
function probeComponents(options = {}) {
  const home = options.home || os.homedir(), env = options.env || process.env, platform = options.platform || process.platform;
  let codex = false; try { codex = !!findCli(env, platform, options.arch || process.arch, home); } catch { }
  const kling = findExecutable('kling', { home, env, platform });
  const checks = {
    ...require('./subscription-cli.cjs').probe({home,env,platform}),
    codex_cli: codex, pippit_cli: native(findPippitBinary({ home, env, platform })),
    dreamina_cli: native(findExecutable('dreamina-canvas', { home, env, platform }) || findExecutable('dreamina', { home, env, platform })),
    workrally_desktop: require('./workrally-quota.cjs').hasWorkRallyDesktop({ home, env, platform }),
    kling_cli: native(kling) || !!kling && file(path.join(path.dirname(kling), 'node_modules/@klingai/cli-cn/dist/cli.js')),
    python: native(findExecutable('python', { home, env, platform })), agent_relay: !!relayInstallation({ home }),
    relay_bridge: file(/(?:^|[/\\])app\.asar(?:[/\\]|$)/.test(__dirname) ? path.join(process.resourcesPath, 'adapters', 'relay-credit-bridge.py') : path.join(__dirname, 'relay-credit-bridge.py')),
    powershell: native(findExecutable('pwsh', { home, env, platform }) || findExecutable('powershell', { home, env, platform })),
  };
  const api = {};
  for (const id of ['deepseek', 'firecrawl', 'tavily','minimax']) {
    const key = !!configuredKey(id, { home, env });
    const dpapi = platform === 'win32' && ['deepseek','firecrawl'].includes(id) && file(path.join(home, '.codex/private/credentials', id + '-api-key.dpapi'));
    api[id] = { key, dpapi };
  }
  let config = '', entries = []; try { config = fs.readFileSync(path.join(home, '.codex/config.toml'), 'utf8'); entries = entriesToml(config); } catch { }
  const mcp = {}, mcpErrors = {};
  for (const id of ['lovart', 'suno', 'runway', 'recraft', 'kling', 'tapnow']) {
    if (id === 'lovart') mcp[id] = entries.some(e => e.kind === 'mcp' && e.name === id);
    else if (id === 'suno') mcp[id] = entries.some(e => e.kind === 'mcp' && e.name === id && e.enabled);
    else try { require('./creative-providers.cjs').officialServer(id, profiles[id].endpoint, { home }); mcp[id] = true; } catch (e) { mcp[id] = false; if(e.message !== 'login_required') mcpErrors[id] = 'invalid_mcp_configuration'; }
  }
  // Only presence booleans and fixed error codes leave this probe. Paths,
  // configuration text and keys stay here.
  const previous=Object.fromEntries(['kling','tapnow'].map(id=>[id,require('./previous-connection.cjs').configured(id,{home})]));
  return { checkedAt: Date.now(), platform, checks, api, mcp, mcpErrors,previous };
}

function accessFor(tool, { probe, previousSelected=false, records = [], queryStatus = null, relayStatus = null, browser = {}, hasCredential = false, native = null, subscriptionRoute = null, relayEnabled = false, now = Date.now() } = {}) {
  const profile = profileFor(tool.id), p = probe || { platform: process.platform, checks: {}, api: {}, mcp: {} };
  const supported = profile.route !== 'unsupported' && profile.os.includes(p.platform);
  let route = profile.route, required = [...profile.components], connected = false;
  let configurationError = p.mcpErrors?.[tool.id] || null;
  const local=tool.id==='kimi'?'kimi':tool.id==='minimax'?'mmx':null;
  const keySelected=tool.id==='minimax'&&(subscriptionRoute==='direct'||hasCredential||p.api?.minimax?.key);
  const useLocal=local&&(subscriptionRoute==='cli'||!subscriptionRoute&&!keySelected&&p.checks[local+'_cli']&&
    (p.checks[local+'_profile']||!relayEnabled||!p.checks.agent_relay||!p.checks.python));
  if(previousSelected&&['kling','tapnow'].includes(tool.id)){
    route='codex_quota';required=['codex_cli'];connected=!!p.previous?.[tool.id];
    if(!connected)configurationError='invalid_mcp_configuration';
  }else if(tool.id==='kimi'&&subscriptionRoute!=='relay'&&p.checks.kimi_desktop){
    route='kimi_desktop';required=['kimi_desktop'];connected=true;
  }else if(useLocal){
    route='subscription_cli';required=[local+'_cli'];connected=!!p.checks[local+'_profile'];
  } else if(native&&(native.selected||profile.nativeOAuth&&!p.mcp[tool.id]&&!configurationError)){
    route='native_mcp';required=[];connected=native.connected;configurationError=null;
  } else if(tool.id==='minimax'&&subscriptionRoute!=='relay'&&(subscriptionRoute==='direct'||hasCredential||p.api?.minimax?.key||!relayEnabled)){
    route='subscription_api';required=[];connected=!!(hasCredential||p.api?.minimax?.key);
  } else if(route==='tapnow'){
    const useMcp=!!(p.mcp.tapnow&&p.checks.codex_cli)||!!configurationError;
    route=useMcp?'codex_mcp':'browser';required=[useMcp?'codex_cli':'browser_extension'];
    connected=useMcp?!!p.mcp.tapnow:!!(browser.enabled&&browser.paired&&browser.providers?.tapnow?.configured);
  } else if (route === 'kling') {
    const useMcp = p.mcp.kling || configurationError;
    route = useMcp ? 'codex_mcp' : 'cli'; required = [useMcp ? 'codex_cli' : 'kling_cli'];
    connected = !configurationError;
  } else if (route === 'api') {
    const a = p.api[tool.id] || {};
    connected = !!(hasCredential || a.key || a.dpapi);
    if (!hasCredential && !a.key && a.dpapi) required = ['powershell'];
  } else if (route === 'codex_mcp') connected = !!p.mcp[tool.id];
  else if (route === 'workrally_desktop') connected = !!p.checks.workrally_desktop;
  else if (route === 'browser') connected = !!(browser.enabled && browser.paired && browser.providers?.[tool.id]?.configured);
  else if (route === 'relay') connected = relayEnabled;
  else connected = supported;
  const checks = required.map(id => ({ id, ready: id === 'browser_extension' ? !!(browser.enabled && browser.paired) : !!p.checks[id] }));
  const missing = checks.filter(c => !c.ready).map(c => c.id), componentReady = supported && !missing.length;
  const canAttempt = componentReady && connected && (route !== 'browser' || !!browser.connected);
  if(route==='relay'&&!queryStatus)queryStatus=relayStatus;
  const active = records.filter(r => r.provider === tool.id && r.status !== 'account_changed');
  const automatic = active.filter(r => !['manual', 'host'].includes(r.source));
  const current = automatic.filter(r => fresh(r, now));
  const latest = automatic.slice().sort((a,b) => b.fetchedAt - a.fetchedAt)[0];
  const known = current.flatMap(r => r.pools).filter(pool => pool.unit !== 'cards' && pool.entitlement !== 'not_in_plan');
  const reading = !active.length ? records.some(r => r.provider === tool.id && r.status === 'account_changed') ? 'account_changed' : 'none'
    : !automatic.length ? 'recorded' : !current.length ? 'stale' : !known.length || known.some(pool => pool.amount == null) ? 'unknown' : known.some(pool => pool.amount > 0) ? 'available' : 'zero';
  const failure = queryStatus && !['ready', 'querying', 'connecting', 'offline', 'stale'].includes(queryStatus) ? queryStatus : null;
  const error = (route==='native_mcp'?native?.error:null) || failure || configurationError || latest?.error || (reading === 'account_changed' ? 'account_changed' : null);
  let status = !supported ? 'unsupported' : !componentReady ? 'component_missing' : !connected ? 'connection_required' : route === 'browser' && !browser.connected ? 'offline' : 'query_available';
  if(route==='subscription_cli'&&componentReady&&!connected)status='login_required';
  if (canAttempt && current.length) status = 'ready';
  if (canAttempt && reading === 'stale') status = 'stale';
  if (canAttempt && ['connecting', 'offline', 'stale'].includes(queryStatus)) status = queryStatus;
  if (error && supported && componentReady && connected) status = ['login_required', 'account_changed'].includes(error) ? error : 'query_failed';
  if (configurationError) status = 'configuration_invalid';
  if (queryStatus === 'querying') status = 'querying';
  if(native?.pending)status='connecting';
  const authorization = ['login_required','account_changed'].includes(error) ? 'required' : current.length ? current.every(r => r.identityVerified) ? 'verified' : 'identity_unverified' : 'unconfirmed';
  return { schemaVersion: 1, profile, discovery: { found: !!tool.connections?.length, evidence: tool.connections || [] },
    components: { ready: componentReady, checks, missing, checkedAt: p.checkedAt || null },
    authorization: { status: authorization, checkedAt: current.length ? Math.max(...current.map(r => r.fetchedAt)) : null },
    query: { supported, route, canAttempt, status, error },
    reading: { status: reading, fetchedAt: latest?.fetchedAt || null, source: latest?.source || null, identityVerified: latest?.identityVerified === true },
    membershipInputVerifiesQuota: false };
}
// Only fixed, public instructions can be copied. No local paths or account data.
function agentSetup(provider,language){
  if(!['codex','xyq','jimeng','kimi','minimax'].includes(provider))return null;
  const name={kimi:'Kimi Code CLI (kimi login)',minimax:'MiniMax CLI (mmx auth login)',codex:'Codex CLI',xyq:'Pippit / 小云雀 pippit-tool-cli',jimeng:'即梦 dreamina-canvas'}[provider];
  const url=profiles[provider].cliGuide||profiles[provider].entry;
  return language==='en'
    ? 'Help me connect '+name+' to Codex Gauge. Check for it first. Only if missing, use the official instructions at '+url+' to install the CLI for my user. Let me sign in myself. Do not request, extract or print secrets, generate content, buy anything or change accounts. Verify a read-only quota check without sharing the result, then tell me to rescan in Gauge.'
    : '帮我把 '+name+' 接入刻度。先检查本机，缺少时才按官方说明 '+url+' 为当前用户安装对应命令行工具。登录授权交给我，别索取、提取或输出密钥、密码和登录信息，不生成内容、不消费、不切换账号。只验证能否只读查询额度，不回传余额，完成后提醒我回刻度重新检测。';
}
module.exports = { agentSetup, profileFor, connectionCatalog, componentCatalog, connectionSource, probeComponents, accessFor, relayInstallation };
