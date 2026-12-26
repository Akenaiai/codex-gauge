'use strict';
const {analyze,summarizeRecord}=require('./ui/credit-overview.js');
const {timing,selectDates,priorityExpiry,renewalToday}=require('./ui/creative-timing.js');
const expiryRules=require('./ui/creative-expiry.js');
const { fresh, poolWithRule } = require('./credit-model.cjs');
const { isDailyCredit } = require('./ui/credit-cadence.js');
const media={xyq:['image','video'],jimeng:['image','video'],workrally:['image','video'],'capcut-hub':['image','video'],lovart:['image','video'],runway:['image','video'],kling:['image','video'],recraft:['image'],ideogram:['image','video'],tapnow:['image','video'],suno:['music'],chatcut:['video'],adobe:['image','video'],canva:['image','video'],'comfy-local':['image','video']};
const download=p=>p.resource==='downloads'||/download|下载/i.test(p.id+' '+p.label+' '+p.labelEn);
function creativePool(provider,p){
  if(p.unit==='cards'||['CNY','USD','tokens'].includes(p.unit)||p.resource==='tools'||download(p))return false;
  if(provider==='minimax')return p.id==='video'&&p.entitlement!=='not_in_plan';
  return !!media[provider]&&!/^window\.|weekly|five_hour|5.hour/i.test(p.id);
}
// These readers provide a generation balance without the credit batches behind it.
const balanceOnly = { suno: 'song_credits', kling: 'effective', xyq: 'effective', jimeng: 'effective',
  workrally: 'effective', 'capcut-hub': 'effective', lovart: 'effective', tapnow: 'effective', ideogram: 'effective', recraft: 'effective' };
function creditExpiryCoverage(record, rules, dates, preferences, now) {
  if (!fresh(record, now) || !expiryRules.isCreative(record.provider) || !['mcp','cli','browser'].includes(record.source)) return null;
  const cutoff = expiryRules.threshold(record.provider, preferences);
  const upcoming = dates.filter(d => d.provider === record.provider && d.kind === 'expiry' && !d.daily && timing(d, now)?.elapsed === false);
  const missing = raw => {
    if (!creativePool(record.provider, raw) || raw.unit !== 'credits' || !(raw.amount > cutoff) ||
        raw.poolType === 'permanent' || raw.expiryStatus === 'never' || isDailyCredit(raw)) return false;
    const pool = poolWithRule(record, raw, rules);
    return !(pool.expiresAt > now || upcoming.some(d => d.recordId === record.id && d.poolId === pool.id));
  };
  const subscription = record.identityVerified && record.pools.find(p => p.poolType === 'subscription' && missing(p));
  if (subscription) return { kind: 'plan', amount: subscription.amount, notify: rules[record.id + '/' + subscription.id]?.notify !== false };
  if (record.provider === 'recraft' && !/ · (basic|advanced|pro|teams?)$/i.test(record.account)) return null;
  const total = record.pools.find(p => p.id === balanceOnly[record.provider] && missing(p));
  if (!total) return null;
  const hasSeparateDate = upcoming.some(d => d.notify !== false &&
    (expiryRules.allows(d, preferences, now) || expiryRules.verifiesUnknownAmount(d, preferences, now)));
  return { kind: hasSeparateDate ? 'partial' : 'balance_only', notify: !hasSeparateDate && rules[record.id + '/' + total.id]?.notify !== false };
}
function creativeSnapshot(state={},now=Date.now()){
  const rows=[],disconnected=[];
  const busy=(state.tools||[]).some(t=>(media[t.id]||t.id==='minimax')&&t.querying===true);
  for(const tool of state.tools||[]){
    if(tool.followed===false||tool.onBoard===false)continue;
    if(!media[tool.id]&&tool.id!=='minimax')continue;
    const records=(tool.records||[]).map(r=>({...r,pools:r.pools.filter(p=>creativePool(tool.id,p))})).filter(r=>r.pools.length);
    const kinds=media[tool.id]||['video'];
    if(tool.id==='minimax'&&!records.length)continue;
    if(!records.length&&!tool.recordedDates?.length&&!tool.webDates?.length){
      if(tool.id!=='minimax'&&(tool.access?.query?.supported||tool.adapter))disconnected.push({id:tool.id,name:tool.name,status:tool.access?.query?.status||tool.queryStatus||'connection_required'});
      continue;
    }
    const allowedDate=e=>{
      if(download({id:e.poolId,label:e.label,labelEn:e.labelEn}))return false;
      if((tool.records||[]).some(r=>r.id===e.recordId))return records.some(r=>r.id===e.recordId&&r.pools.some(p=>p.id===e.poolId));
      return tool.id!=='minimax'||/video|视频/i.test(e.label+' '+e.labelEn);
    };
    // A media entitlement of a coding service is summarized independently.
    const view={...tool,expiryPreferences:state.creativeExpiry,id:tool.id==='minimax'?'creative-minimax':tool.id,records,webDates:(tool.webDates||[]).filter(allowedDate),recordedDates:(tool.recordedDates||[]).filter(allowedDate)};
    const row=analyze(view,state.rules||{},now);
    // The center may flag mixed accounts as unknown; preview the selected account.
    row.status=row.record?summarizeRecord(row.record,view.id,state.rules||{},now).status:'unknown';
    const dates=row.dates.filter(d=>!d.card).map(d=>({...d,provider:tool.id}));
    const selected=selectDates(dates,now);
    const expiry=row.status==='unknown'?null:priorityExpiry(dates,row.status,now,state.creativeExpiry,tool.id);
    const reminders = state.enabled !== false && state.reminders !== false;
    const renewal = reminders ? renewalToday(dates, now) : null;
    const verifyExpiry = reminders ? dates.find(d => d.kind === 'expiry' && d.notify !== false &&
      expiryRules.verifiesUnknownAmount(d, state.creativeExpiry, now) &&
      expiryRules.shouldNotify(d, state.creativeExpiry, now)) || null : null;
    const attentionDate = expiry || verifyExpiry || renewal;
    // A valid reminder can outlive the balance reading.
    if(row.status === 'unknown' && !attentionDate){
      if(tool.id!=='minimax'&&(tool.access?.query?.supported||tool.adapter))disconnected.push({id:tool.id,name:tool.name,status:tool.access?.query?.status||tool.queryStatus||'offline'});
      continue;
    }
    rows.push({id:tool.id,name:tool.name,kinds,status:row.status,amount:row.metric?.amount??null,unit:row.metric?.unit||'credits',label:row.metric?.label||null,labelEn:row.metric?.labelEn||null,
      fetchedAt:row.record?.fetchedAt||null,source:row.record?.source||null,account:row.record?.account||null,accountCount:row.accountCount,
      expiryThreshold:expiryRules.threshold(tool.id,state.creativeExpiry),expiryStage:expiryRules.stage(timing(expiry,now)),expiryBatchKey:expiry?expiryRules.batchKey(expiry):null,
      expiryCoverage:creditExpiryCoverage(row.record,state.rules||{},dates,state.creativeExpiry,now)?.kind||null,
      dates:[...new Set([expiry,verifyExpiry,renewal,selected.expiry,selected.reset,...dates].filter(Boolean))].slice(0,4),expiring:!!expiry,priorityExpiry:expiry,
      verifyExpiry,renewalToday:renewal,attentionDate,
      expiryNeedsCheck:!!expiry&&(row.status==='unknown'||expiry.stale||['web','user','user_schedule'].includes(expiry.source)||!!expiry.account&&expiry.account!==row.record?.account),
      expiryIsPrimary:!!expiry&&expiry.recordId===row.record?.id&&expiry.poolId===row.metric?.id,criticalExpiry:!!expiry&&timing(expiry,now).critical,querying:tool.querying===true,queryStatus:tool.queryStatus||null,urgent:row.urgent});
  }
  rows.sort((a,b)=>Number(b.expiring)-Number(a.expiring) ||
    Number(!!b.attentionDate)-Number(!!a.attentionDate) ||
    (a.attentionDate&&b.attentionDate?timing(a.attentionDate,now).order-timing(b.attentionDate,now).order:0) ||
    ({available:0,unknown:1,empty:2}[a.status]-{available:0,unknown:1,empty:2}[b.status]) || a.name.localeCompare(b.name));
  return{rows,disconnected,expiring:rows.filter(r=>r.expiring).length,attention:rows.filter(r=>r.attentionDate).length,
    available:rows.filter(r=>r.status==='available').length,empty:rows.filter(r=>r.status==='empty').length,
    unknown:rows.filter(r=>r.status==='unknown').length,enabled:state.enabled!==false,busy};
}
function creativeQueryTargets(state){const ids=(state.tools||[]).filter(t=>['xyq','jimeng','workrally','capcut-hub','lovart','suno','runway','kling','recraft','tapnow','ideogram'].includes(t.id)&&t.queryReady).map(t=>t.id);if((state.tools||[]).some(t=>t.id==='minimax'&&t.records?.some(r=>r.pools.some(p=>creativePool('minimax',p)))))ids.push('minimax');return ids;}
module.exports={creativeSnapshot,creativeQueryTargets,creativePool,creditExpiryCoverage};
