'use strict';
const { app, BrowserWindow, ipcMain, screen, nativeTheme, Tray, Menu, nativeImage, Notification, shell, session, powerMonitor, safeStorage, clipboard, net } = require('electron');
const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const path = require('node:path');
const fs = require('node:fs');
const { Store } = require('./store.cjs');
const { createStartup } = require('./startup.cjs');
const { QuotaService } = require('./cli.cjs');
const { ResetFeed, PAGE } = require('./reset-feed.cjs');
const { resetAlerts, newsPlan } = require('./reminders.cjs');
const { NotificationDelivery, configureActivation } = require('./notifications.cjs');
const { placeBadge, placePanel, clampRect, creditAlerts } = require('./domain.cjs');
const { CreditCenter } = require('./credit-center.cjs');
const {observationNotice}=require('./credit-date-observations.cjs');
const {CreditSecrets}=require('./credit-credentials.cjs');
const {OAuthVault,NativeMcp}=require('./native-mcp.cjs');
const {BrowserLink}=require('./browser-link.cjs');
const {policyFor}=require('./credit-policies.cjs');
const {creativeSnapshot,creativeQueryTargets}=require('./creative-credits.cjs');
const { readCursor, readQoder, codingRows, codingQueryTargets } = require('./coding-quotas.cjs');
const { readKiloQuota } = require('./kilo-quota.cjs');
const { readDevinQuota } = require('./devin-quota.cjs');
const creativeExpiryRules=require('./ui/creative-expiry.js');
const ROOT = path.resolve(__dirname, '..');
const preview = process.platform === 'darwin' && require('../package.json').gaugePreview === true;
app.setName(preview ? 'Codex Gauge 049' : 'Codex Gauge');
app.setAppUserModelId(preview ? 'com.aken.codexgauge.preview049' : 'com.aken.codexgauge');
// A parallel Mac build must stay isolated even when opened normally in Finder.
if (preview) {
  const profile = path.join(app.getPath('appData'), 'Codex Gauge 049');
  app.setPath('userData', profile); app.setPath('sessionData', profile);
}
const demo = process.argv.includes('--demo');
if (demo) app.setPath('userData', path.join(app.getPath('temp'), 'codex-gauge-demo'));
const centerProfile = !app.isPackaged && process.argv.find(a => a.startsWith('--center-profile='));
const isolatedCenter = !!centerProfile;
if (centerProfile && !app.isPackaged) app.setPath('userData', path.resolve(centerProfile.slice('--center-profile='.length)));
const openNotificationPanel = (target='codex') => { if(target==='center'){openCenter();return;}closePanel();pinnedPanel = true; openPanel(true, true);panelFace=target==='creative'?'creative':'codex';broadcast();panel.focus(); };
const primary = app.requestSingleInstanceLock();
const activation = primary ? configureActivation({ app, Notification, open: openNotificationPanel, platform: demo ? 'preview' : process.platform }) : null;
if (!primary) app.quit();
else app.whenReady().then(start);
let badge, panel, tray, store, quota, resetFeed, observer, watchdog, host = {}, lastHost = 0, pinnedPanel = false, forcedPanel = false;
let hoverTimer, leaveTimer, drag, dragTimer, quitting = false, helperRetries = 0, hostGeneration = 0, hadAnchor = false;
let badgeRaisedAt = 0;
let panelFace = 'codex';
let cursor = { status: 'idle' }, qoder = { status: 'idle' }, desktopQuotaBusy = false, desktopQuotaTimer;
let kilo = { status: 'idle' }, kiloBusy = false, kiloCheckedAt = 0, kiloTimer;
let devin = { status: 'idle' }, devinBusy = false, devinCheckedAt = 0;
let update = { state: 'idle' }, startup, startupError = false, delivery, reminderTimer;
let center, centerWindow, creditSecrets, browserLink, browserLinkError, nativeMcp;
const browserExtensionRoot=()=>app.isPackaged?path.join(process.resourcesPath,'browser-extension'):path.join(ROOT,'browser-extension');
const zh = () => store.settings.language === 'zh-CN';
const text = (cn, en) => zh() ? cn : en;
const nativeDirectory = () => app.isPackaged ? path.join(process.resourcesPath, 'native') : path.join(ROOT, 'native/bin');

function state() {
  const credits = center?.state();
  return { ...quota.state(), settings: { ...store.settings, panelFace }, dark: store.settings.theme === 'dark' || store.settings.theme === 'system' && nativeTheme.shouldUseDarkColors,
    settingsError: store.error, startupError, notificationDelivery: delivery?.state(), host: { menuReading: process.platform === 'darwin' && typeof tray !== 'undefined' && !!tray && !tray.isDestroyed() && !!tray.getTitle(), appName: app.getName?.() || "Codex Gauge", exists: !!host.exists, anchored: !!host.anchored, windowFollowing: !!host.windowFollowing, platform: process.platform, accessibilityRequired: !!host.accessibilityRequired, reason: host.reason },
    resetFeed: resetFeed.state(),creative:creativeSnapshot(credits), update, version: app.getVersion(), demo,
    panelOpen: !!panel?.isVisible(), coding: { cursor:store.settings.showCursor?cursor:null, qoder, kilo:store.settings.showKilo?kilo:null, kiloBusy:!!store.settings.showKilo&&kiloBusy, devin:store.settings.showDevin?devin:null, devinBusy:!!store.settings.showDevin&&devinBusy, busy: desktopQuotaBusy, rows: codingRows(credits) } };
}
function centerState() { return { ...center.state(), language: store.settings.language, dark: store.settings.theme === 'dark' || store.settings.theme === 'system' && nativeTheme.shouldUseDarkColors }; }
function broadcast() {
  const windows = [badge, panel].filter(w => w && !w.isDestroyed());
  if (windows.length) {
    const snapshot = state();
    for (const window of windows) window.webContents.send('gauge:state', snapshot);
  }
  if (centerWindow && !centerWindow.isDestroyed() && center) centerWindow.webContents.send('credits:state', centerState());
}
function openCenter() {
  if (panel?.isVisible()) closePanel();
  if (centerWindow && !centerWindow.isDestroyed()) { centerWindow.show(); centerWindow.focus(); return; }
  centerWindow = new BrowserWindow({ width: 1180, height: 820, minWidth: 700, minHeight: 560, show: false,
    backgroundColor: '#f5f4ef', title: text('刻度 · 额度中心', 'Codex Gauge · Credit center'), icon: path.join(ROOT, 'assets/icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false } });
  centerWindow.setMenu(null);
  centerWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  centerWindow.webContents.on('will-navigate', e => e.preventDefault());
  centerWindow.webContents.on('will-attach-webview', e => e.preventDefault());
  centerWindow.loadFile(path.join(__dirname, 'ui/credits.html'));
  centerWindow.once('ready-to-show', () => { centerWindow?.show();quota.setActive(true); });
  centerWindow.on('closed', () => { centerWindow = null;updateVisibility(); });
}
function createWindow(width, height, view) {
  const win = new BrowserWindow({ width, height, show: false, frame: false, transparent: true, resizable: false,
    maximizable: false, minimizable: false, hasShadow: false, skipTaskbar: true, alwaysOnTop: true,
    title: view === 'badge' ? 'Codex Gauge' : 'Codex Gauge · Panel',
    icon: path.join(ROOT, 'assets', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true,
      backgroundThrottling: true, spellcheck: false } });
  win.setMenu(null);
  win.setAlwaysOnTop(true, 'screen-saver');
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.on('will-attach-webview', e => e.preventDefault());
  win.loadFile(path.join(__dirname, 'ui', 'index.html'), { query: { view } });
  win.on('closed', () => { if (!quitting) app.quit(); });
  return win;
}
function areaFor(point) { return screen.getDisplayNearestPoint(point).workArea; }
function panelBounds() {
  const bounds = badge.getBounds(), area = areaFor(bounds);
  return placePanel(bounds, area, 356, Math.min(650, area.height - 16));
}
function layout() {
  if (!badge || drag) return;
  const settings = store.settings;
  if (process.platform !== 'darwin' && settings.topmost && settings.floating) badge.setBounds(clampRect({ ...settings.floating, width: 52, height: 52 }, areaFor(settings.floating)));
  else if (host.anchored || host.windowFollowing) {
    const point = process.platform === 'win32' ? screen.screenToDipPoint({ x: host.x, y: host.y }) : { x: host.x, y: host.y };
    const offset = host.windowFollowing ? settings.windowOffset : host.footer ? settings.footerOffset : settings.offset;
    const work = areaFor(point);
    let target = placeBadge({ ...point, footer: host.footer, compact: process.platform === 'darwin' }, work, offset);
    if (host.windowFollowing && host.windowFrame) {
      target = clampRect(clampRect(target, host.windowFrame), work);
    }
    badge.setBounds(target);
  }
  if (panel.isVisible() && !forcedPanel) panel.setBounds(panelBounds());
}
function updateVisibility() {
  if (quitting) return;
  const visible = demo || host.exists && (host.platform === 'darwin' ? (host.anchored || host.windowFollowing) && !host.minimized && host.foreground : store.settings.topmost ? (host.anchored || hadAnchor || store.settings.floating) : host.anchored && !host.minimized && host.foreground);
  if (visible) {
    layout();
    const wasVisible = badge.isVisible();
    if (!wasVisible) badge.showInactive();
    // Windows can leave a visible, topmost-marked badge behind the host.
    // Repair actual order without activating the badge or changing preferences.
    if (!wasVisible || Date.now() - badgeRaisedAt >= 2000) {
      badge.moveTop();
      if (panel.isVisible()) panel.moveTop();
      badgeRaisedAt = Date.now();
    }
  } else { badgeRaisedAt = 0; badge.hide(); if (!forcedPanel) closePanel(); }
  quota.setActive(host.platform === 'darwin' || !!host.exists || forcedPanel || demo || typeof centerWindow !== 'undefined' && centerWindow && !centerWindow.isDestroyed() && centerWindow.isVisible());
  const sources = store.settings.resetNewsSources;
  resetFeed.setSources?.(sources);
  resetFeed.setActive(!demo && store.settings.resetNews && (!Array.isArray(sources) || sources.length > 0) && (!!host.exists || forcedPanel));
}
function openPanel(activate = false, force = false) {
  if (!panel.isVisible()) panelFace = 'codex';
  clearTimeout(leaveTimer); clearTimeout(hoverTimer); forcedPanel = force || forcedPanel;
  if (force) {
    const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    const height = Math.min(650, area.height - 16);
    panel.setBounds({ x: area.x + area.width - 380, y: area.y + area.height - height - 12, width: 356, height });
    quota.setActive(true);
    const sources = store.settings.resetNewsSources;
    resetFeed.setSources?.(sources);
    resetFeed.setActive(!demo && store.settings.resetNews && (!Array.isArray(sources) || sources.length > 0));
  } else panel.setBounds(panelBounds());
  if (activate) panel.show(); else panel.showInactive();
  panel.moveTop();
  broadcast();
}
function closePanel() {
  const wasVisible = panel?.isVisible();
  clearTimeout(leaveTimer); clearTimeout(hoverTimer); pinnedPanel = false; forcedPanel = false; panel?.hide();
  const changed = panelFace !== 'codex';
  panelFace = 'codex';
  if (wasVisible || changed) broadcast();
}
async function refreshDesktopQuotas() {
  if (desktopQuotaBusy || !panel.isVisible() || panelFace !== 'coding' || quitting || demo) return;
  desktopQuotaBusy = true;
  broadcast();
  const executable = name => process.platform === 'win32' ? path.join(nativeDirectory(), name + '.exe') : null;
  const [cursorResult, qoderResult] = await Promise.all([
    !store.settings.showCursor ? null : readCursor(executable('CursorUsage')),
    readQoder(executable('QoderUsage'))
  ]);
  if (cursorResult) cursor = { ...cursor, ...cursorResult };
  qoder = ['empty', 'multiple'].includes(qoderResult.status) ? qoderResult : { ...qoder, ...qoderResult };
  desktopQuotaBusy = false;
  if (!quitting) broadcast();
}
async function refreshKilo(force = false) {
  if (!store.settings.showKilo || kiloBusy || !panel.isVisible() || panelFace !== 'coding' || quitting || demo ||
      (!force && Date.now() - kiloCheckedAt < 60000)) return;
  kiloCheckedAt = Date.now();
  kiloBusy = true;
  broadcast();
  kilo = await readKiloQuota();
  kiloBusy = false;
  if (!quitting) broadcast();
}
async function refreshDevin(force = false) {
  if (!store.settings.showDevin || process.platform !== 'win32' || devinBusy || !panel.isVisible() || panelFace !== 'coding' || quitting || demo ||
      (!force && Date.now() - devinCheckedAt < 60_000)) return;
  devinCheckedAt = Date.now();
  devinBusy = true;
  broadcast();
  devin = await readDevinQuota(path.join(nativeDirectory(), 'DevinUsage.exe'));
  devinBusy = false;
  if (!quitting) broadcast();
}
function save(patch) {
  try { store.save(patch); refreshTray(); broadcast(); layout(); updateVisibility(); return { ok: true }; }
  catch { store.error = true; broadcast(); return { ok: false, error: 'save_failed' }; }
}
function resetPosition() {
  return save({ offset: { x: 0, y: 0 }, windowOffset: { x: 0, y: 0 }, footerOffset: { x: 0, y: 0 }, floating: null });
}
function macMenuReading(state, now = Date.now()) {
  const snapshot = state?.snapshot;
  if (state?.status !== 'ready' || !snapshot || !Number.isFinite(snapshot.fetchedAt) ||
      now - snapshot.fetchedAt > 180000 || now < snapshot.fetchedAt) return '';
  const valid = period => period && Number.isFinite(period.remaining) &&
    period.remaining >= 0 && period.remaining <= 100 && (!period.resetsAt || period.resetsAt > now);
  const candidates = [snapshot.fiveHour, snapshot.weekly].filter(valid);
  if (!candidates.length) return '';
  return Math.round(Math.min(...candidates.map(period => period.remaining))) + '%';
}
function syncMenuReading() {
  if (process.platform !== 'darwin' || !tray || tray.isDestroyed() || quitting) return;
  const title = macMenuReading(quota.state());
  if (tray.getTitle() !== title) tray.setTitle(title, { fontType: 'monospacedDigit' });
}
function refreshTray() {
  const s = store.settings;
  tray.setToolTip(text('刻度 · Codex 剩余额度', 'Codex Gauge · Remaining usage'));
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: text('查看额度', 'Open gauge'), click: () => { pinnedPanel = true; openPanel(true, true); } },
    { label: text('额度中心 · 全部 AI 工具', 'Credit center · All AI tools'), click: openCenter },
    ...(process.platform === 'darwin' ? [] : [{ label: text('保持置顶', 'Keep on top'), type: 'checkbox', checked: s.topmost, click: item => save({ topmost: item.checked }) }]),
    ...(process.platform === 'darwin' ? [
      ...(!s.macAnchorEnabled ? [{ label: text('跟随 ChatGPT 窗口', 'Follow ChatGPT window'), click: () => action('mac-window-follow') }] : []),
      { label: text('精准头像跟随设置…', 'Set up precise profile anchoring…'), click: () => action('accessibility') },
      ...(s.macAnchorEnabled ? [{ label: text('仅用菜单栏', 'Menu bar only'), click: () => action('mac-menu-only') }] : [])
    ] : []),
    { label: text('恢复默认位置', 'Reset position'), click: resetPosition },
    { type: 'separator' },
    { label: text('退出刻度', 'Quit Codex Gauge'), click: async () => {
      try { if (store.settings.autostart) await startup.pause(); app.quit(); }
      catch { store.error = true; broadcast(); }
    } }
  ]));
}
function updateDrag() {
  if (!drag) return;
  const p = screen.getCursorScreenPoint();
  badge.setBounds(clampRect({ ...drag.bounds, x: drag.bounds.x + p.x - drag.cursor.x,
    y: drag.bounds.y + p.y - drag.cursor.y }, areaFor(p)));
}
function observe() {
  if (!['win32', 'darwin'].includes(process.platform)) { host = {}; updateVisibility(); return; }
  if (process.platform === 'darwin' && !store.settings.macAnchorEnabled) {
    host = { exists: false, anchored: false, platform: 'darwin', accessibilityRequired: true };
    updateVisibility(); broadcast(); return;
  }
  const generation = ++hostGeneration;
  let failedHandled = false;
  const accept = line => {
    if (generation !== hostGeneration) return;
    const event = JSON.parse(line);
    if (event.dismissPanel) {
      if (panel.isVisible()) { closePanel(); updateVisibility(); }
      return;
    }
    if (demo) return;
    host = { ...event, platform: process.platform };
    lastHost = Date.now(); helperRetries = 0;
    if (host.anchored) hadAnchor = true; else if (!host.exists) hadAnchor = false;
    updateVisibility(); broadcast();
  };
  const failed = () => {
    if (quitting || generation !== hostGeneration || failedHandled) return;
    failedHandled = true; observer?.kill(); observer = null;
    host = { platform: process.platform, reason: 'observer_failed' }; lastHost = 0; updateVisibility(); broadcast();
    if (helperRetries++ < 3) setTimeout(() => { if (!quitting && generation === hostGeneration) observe(); }, 3000);
  };
  const base = path.join(app.isPackaged ? process.resourcesPath : ROOT, app.isPackaged ? 'native' : 'native/bin');
  if (process.platform === 'darwin') {
    try {
      const addon = require(path.join(base, 'GaugeHostMac.node'));
      const poll = () => { try { accept(addon.read(process.pid)); } catch { failed(); } };
      const timer = setInterval(poll, 150);
      observer = { kill() { clearInterval(timer); addon.stop(); } };
      poll();
    } catch { failed(); }
    return;
  }
  const handle = win => win.getNativeWindowHandle().readBigUInt64LE().toString();
  observer = spawn(path.join(base, 'GaugeHost.exe'), [String(process.pid), handle(panel), handle(badge)], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  createInterface({ input: observer.stdout }).on('line', line => { try { accept(line); } catch { } });
  observer.once('error', failed); observer.once('exit', failed);
}
async function checkUpdate() {
  if (update.state === 'checking') return;
  update = { state: 'checking' }; broadcast();
  try {
    const response = await fetch('https://api.github.com/repos/Akenaiai/codex-gauge/releases/latest', {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Codex-Gauge' }, signal: AbortSignal.timeout(12000) });
    if (response.status === 404) update = { state: 'unreleased' };
    else {
      if (!response.ok) throw new Error();
      const release = await response.json(); const version = String(release.tag_name || '').replace(/^v/, '');
      if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error();
      const a = version.split('.').map(Number), b = app.getVersion().split('.').map(Number);
      const newer = a[0] > b[0] || a[0] === b[0] && (a[1] > b[1] || a[1] === b[1] && a[2] > b[2]);
      update = { state: newer ? 'available' : 'current', version };
    }
  } catch { update = { state: 'failed' }; }
  broadcast();
}
async function action(name, value) {
  switch (name) {
    case 'enter': clearTimeout(leaveTimer); if (value === 'badge' && !drag) hoverTimer = setTimeout(() => openPanel(), 220); break;
    case 'leave': clearTimeout(hoverTimer); if (!pinnedPanel && !forcedPanel && !drag) leaveTimer = setTimeout(closePanel, 450); break;
    case 'toggle': if (panel.isVisible() && pinnedPanel) closePanel(); else { pinnedPanel = true; openPanel(true); } break;
    case 'close': closePanel(); updateVisibility(); break;
    case 'credit-center': openCenter(); break;
    case 'mac-window-follow':
      if (process.platform === 'darwin') {
        const result = save({ macAnchorEnabled: true });
        if (!result.ok) return result;
        if (!observer) observe();
      }
      break;
    case 'mac-menu-only':
      if (process.platform === 'darwin') {
        const result = save({ macAnchorEnabled: false });
        if (!result.ok) return result;
        hostGeneration++; observer?.kill(); observer = null; lastHost = 0;
        observe();
      }
      break;
    case 'accessibility':
      if (process.platform === 'darwin') {
        // Let people select just the host application in System Settings.
        const result = save({ macAnchorEnabled: true });
        if (!result.ok) return result;
        if (!observer) observe();
        await shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility');
        if (app.isPackaged) shell.showItemInFolder(path.resolve(process.execPath, '../../..'));
      }
      break;
    case 'refresh': await Promise.allSettled([quota.refresh(), resetFeed.refresh()]); break;
    case 'creative-refresh': await Promise.allSettled(creativeQueryTargets(center.state()).map(id=>center.refresh(id,{manual:true})));break;
    case 'coding-refresh':
      await Promise.allSettled([refreshDesktopQuotas(), refreshKilo(true), refreshDevin(true),
        ...codingQueryTargets(center.state()).map(id => center.refresh(id, { manual: true }))]);
      break;
    case 'open-creative': openNotificationPanel('creative');break;
    case 'creative-expiry-settings':
    case 'creative-expiry-dismiss': {
      try{if(name==='creative-expiry-settings')center.setCreativeExpiry(value?.provider,value?.threshold);else center.dismissCreativeExpiry(value);return{ok:true};}
      catch{return{ok:false,error:'save_failed'};}
    }
    case 'panel-face': {
      if (!['codex', 'coding', 'creative'].includes(value) || !panel.isVisible()) return { ok: false };
      panelFace = value; broadcast();
      if (value === 'coding') { refreshDesktopQuotas(); refreshKilo(true); refreshDevin(true); }
      return { ok: true };
    }
    case 'reset-news-source': {
      const event = resetFeed.state().events.find(e => e.id === value);
      await shell.openExternal(event?.sourceUrl || event?.pageUrl || PAGE); break;
    }
    case 'settings': {
      if (!value || typeof value !== 'object') return { ok: false };
      const patch = {};
      for (const key of ['theme', 'language', 'topmost', 'notifications', 'resetReminders', 'resetNews', 'resetNewsSources', 'showCursor', 'showDevin', 'showKilo']) if (key in value) patch[key] = value[key];
      if ('autostart' in value) {
        if (!app.isPackaged) return { ok: false, error: 'install_first' };
        patch.autostart = value.autostart === true;
      }
      const previousAutostart = store.settings.autostart;
      const result = save(patch);
      if (result.ok && 'autostart' in patch) {
        try { await startup.set(patch.autostart); startupError = false; broadcast(); }
        catch {
          save({ autostart: previousAutostart });
          // Mac registration is transactional and may have restored a legacy helper
          // whose enabled state was not represented by the old login preference.
          if (process.platform !== 'darwin') try { await startup.set(previousAutostart); } catch { }
          startupError = true; broadcast(); return { ok: false, error: 'save_failed' };
        }
      }
      return result;
    }
    case 'reset-position': return resetPosition();
    case 'check-update': await checkUpdate(); break;
    case 'releases': await shell.openExternal('https://github.com/Akenaiai/codex-gauge/releases'); break;
    case 'source': await shell.openExternal('https://github.com/Akenaiai/codex-gauge'); break;
    case 'drag-start': {
      if (drag) break;
      const cursor = screen.getCursorScreenPoint();
      const dx = Number.isFinite(value?.dx) ? Math.max(-2000, Math.min(2000, value.dx)) : 0;
      const dy = Number.isFinite(value?.dy) ? Math.max(-2000, Math.min(2000, value.dy)) : 0;
      const offsetKey = host.windowFollowing ? 'windowOffset' : host.footer ? 'footerOffset' : 'offset';
      drag = { cursor: { x: cursor.x - dx, y: cursor.y - dy }, bounds: badge.getBounds(), offsetKey, offset: store.settings[offsetKey] };
      updateDrag(); dragTimer = setInterval(updateDrag, 16); break;
    }
    case 'drag-end': {
      clearInterval(dragTimer);
      if (!drag) break;
      updateDrag();
      const b = badge.getBounds(); const start = drag; drag = null;
      if (store.settings.topmost) save({ floating: { x: b.x, y: b.y } });
      else save({ [start.offsetKey]: { x: start.offset.x + b.x - start.bounds.x, y: start.offset.y + b.y - start.bounds.y } });
      break;
    }
    default: return { ok: false };
  }
  return { ok: true };
}
function processResetReminders() {
  if (demo || quitting || !quota.active) return;
  const snapshot = quota.status === 'ready' ? quota.snapshot : null;
  const plan = newsPlan(resetFeed.state(), store.newsSeen, store.ledger, snapshot, Date.now(), store.deliveries);
  const seenChanged = JSON.stringify(plan.seen) !== JSON.stringify(store.newsSeen);
  const alerts = store.settings.resetReminders && Notification.isSupported()
    ? [...resetAlerts(snapshot, quota.accountKey, store.ledger), ...plan.alerts] : [];
  if (!alerts.length && !seenChanged) return;
  const previousSeen = store.newsSeen, added = [];
  store.newsSeen = plan.seen;
  // Persist discovery together with the baseline so a failed first submission is retryable.
  for (const alert of alerts) if (!store.deliveries[alert.key]) {
    store.deliveries[alert.key] = { status: 'queued', attempts: 0, expiresAt: alert.expiresAt, nextAt: 0 };
    added.push(alert.key);
  }
  try { if (seenChanged || added.length) store.save(); } catch {
    store.newsSeen = previousSeen; for (const key of added) delete store.deliveries[key];
    store.error = true; return;
  }
  for (const alert of alerts) {
    let title, body;
    if (alert.event) {
      const e = alert.event, credit = e.type === 'reset_credit';
      title = e.status === 'confirmed' ? text('重置消息有更新', 'Reset announcement updated') : !e.kindKnown ? text('重置消息预告，形式待核对', 'Reset event announced; type unspecified') : text(credit ? '重置卡发放预告' : '额度重置预告', credit ? 'Reset credits announced' : 'Usage reset announced');
      body = text('AIHOT 整理：', 'Via AIHOT: ') + (e.status === 'confirmed'
        ? text(e.confirmation === 'source_post' ? '原帖已有确认，请查看账户实际变化。' : e.confirmation === 'receipt_review' ? '回执整理显示已确认，请核对原帖与账户。' : '消息标为已确认，确认依据仍需核对原帖与账户。', e.confirmation === 'source_post' ? 'A source post confirms the event. Check your account for actual changes.' : e.confirmation === 'receipt_review' ? 'Receipt review indicates confirmation. Check the source and your account.' : 'The event is marked confirmed; verify the basis in the source and your account.')
        : e.until ? text(`预计时间范围至 ${new Date(e.until).toLocaleString('zh-CN')}，具体以原帖为准。`, `Announced window ends ${new Date(e.until).toLocaleString('en')}; check the source for timing.`)
          : text('具体时间尚未明确，可查看原帖。', 'Timing has not been specified. Open the source post.'));
      if (alert.urgent) body += text(' 近期有任务可先安排，使用重置卡前先核对。', ' Plan pending work and check before using a reset credit.');
    } else {
      const label = alert.window === 300 ? text('5 小时额度', '5-hour usage') : alert.window === 10080 ? text('本周额度', 'Weekly usage') : text(`${alert.window} 分钟周期`, `${alert.window}-minute window`);
      title = text('额度即将周期重置', 'Usage window resets soon');
      const hours = Math.floor(alert.minutes / 60), minutes = alert.minutes % 60;
      const timeLeft = [hours && text(`${hours} 小时`, `${hours}h`), minutes && text(`${minutes} 分钟`, `${minutes}m`)].filter(Boolean).join(' ');
      body = text(`${label}还剩 ${alert.remaining}%，约 ${timeLeft}后重置。有待办任务的话，建议优先用掉这部分额度。`, `${label} has ${alert.remaining}% remaining and resets in about ${timeLeft}. Use this quota for pending tasks before it resets.`);
    }
    const prefix = alert.event ? (alert.event.providerLabel || 'Codex') : 'Codex';
    delivery.send(alert, { title: prefix + ' · ' + title, body, silent: true });
  }
}
function processCreditReminders() {
  if (demo || quitting || !quota.active || !store.settings.notifications || quota.status !== 'ready') return;
  for (const alert of creditAlerts(quota.snapshot, quota.accountKey, store.ledger)) {
    delivery.send(alert, { title: text('Codex 重置卡即将到期', 'Codex reset credit expiring'),
      body: text(`有一张重置卡将在约 ${alert.hours} 小时内到期。`, `A reset credit expires in about ${alert.hours} hours.`), silent: true });
  }
}
function shouldOpenCenterOnLaunch(platform, onboarded, argv, profile) {
  return !!profile || argv.includes('--credit-center') || (platform !== 'darwin' && !onboarded);
}
function needsMacStartupPanel(settings, host) {
  return !settings.macAnchorEnabled || (!!host.accessibilityRequired && !host.windowFollowing && host.reason !== 'background') || host.reason === 'observer_failed';
}
async function start() {
  store = new Store(app.getPath('userData')); quota = new QuotaService(); resetFeed = new ResetFeed({ sources: store.settings.resetNewsSources });
  creditSecrets=new CreditSecrets(app.getPath('userData'),safeStorage);
  const diagnosticOptions = preview && require('../package.json').gaugeRpcDiagnostics === true
    ? { rpcFactory: require('./rpc-diagnostics.cjs').diagnosticFactory(require('./rpc-diagnostics.cjs').boundedFileTrace(path.join(app.getPath('userData'), 'rpc-stages.jsonl'))) } : {};
  nativeMcp=new NativeMcp(new OAuthVault(app.getPath('userData'),safeStorage),{fetch:(url,options)=>net.fetch(url,{...options,useSessionCookies:false}),openExternal:url=>shell.openExternal(url)});
  center = new CreditCenter(app.getPath('userData'),{...diagnosticOptions,...(isolatedCenter ? {home:app.getPath('userData'),env:{PATH:''},hostTools:[]} : {}),nativeMcp,credentialProvider:id=>creditSecrets.get(id),saveCredential:(id,key)=>creditSecrets.set(id,key),hasCredential:id=>{try{return creditSecrets.has(id);}catch{return false;}},browserState:()=>browserLink?.state()||{enabled:false,error:browserLinkError},browserRefresh:(id,options)=>browserLink?browserLink.requestRead(id,options):Promise.reject(Error('browser_setup_required')),browserControl:()=>browserLink?.syncPause()});
  if (!isolatedCenter && !demo) try{const manifest=JSON.parse(fs.readFileSync(path.join(browserExtensionRoot(),'manifest.json'),'utf8'));browserLink=new BrowserLink(app.getPath('userData'),safeStorage,{extensionKey:manifest.key,receive:(record,meta)=>center.acceptBrowserReading(record,meta),paused:()=>!center.enabled,canRead:id=>id!=='tapnow'||!center.records.some(r=>r.provider==='tapnow'&&r.source==='mcp'&&require('./credit-model.cjs').fresh(r))});browserLink.on('state',broadcast);browserLink.on('connected',id=>{if(center.enabled&&!center.stopped)center.refresh(id);});browserLink.on('unavailable',(id,error)=>{if(!quitting)center.browserUnavailable(id,error);});await browserLink.start();}catch{browserLinkError='browser_component_missing';}

  delivery = new NotificationDelivery({ store, Notification, open: openNotificationPanel, changed: () => { if (panel) broadcast(); } });
  startup = createStartup(app, ROOT, undefined, preview ? { label: 'com.aken.codexgauge.preview049.follow' } : {});
  if (app.isPackaged && !demo && store.settings.autostart) {
    try { await startup.set(true); } catch { startupError = true; }
  }
  if (process.platform === 'darwin') store.settings.topmost = false;
  if (isolatedCenter) {
    quota.setActive = () => {}; quota.refresh = async () => {};
    resetFeed.setActive = () => {}; resetFeed.refresh = async () => {};
  }
  session.defaultSession.setPermissionRequestHandler((_w, _p, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  badge = process.platform === 'darwin' ? createWindow(68, 36, 'badge') : createWindow(52, 52, 'badge');
  panel = createWindow(356, 650, 'panel');
  if (process.platform !== 'win32') panel.on('blur', () => { if (panel.isVisible()) closePanel(); });
  const trayImage = nativeImage.createFromPath(path.join(ROOT, 'assets', process.platform === 'darwin' ? 'GaugeTemplate.png' : 'tray.png'));
  if (process.platform === 'darwin') trayImage.setTemplateImage(true);
  tray = new Tray(trayImage);
  refreshTray();
  // AppKit dispatches a tray click even when the user dismisses the menu.
  // On macOS only the selected menu item should open a window.
  if (process.platform !== 'darwin') tray.on('click', () => { pinnedPanel = true; openPanel(true, true); });
  ipcMain.handle('gauge:state', event => { if (![badge.webContents, panel.webContents].includes(event.sender)) throw new Error('Unauthorized'); return state(); });
  ipcMain.handle('gauge:action', (event, name, value) => {
    if (![badge.webContents, panel.webContents].includes(event.sender) || event.senderFrame !== event.sender.mainFrame || typeof name !== 'string') throw new Error('Unauthorized');
    return action(name, value);
  });
  const centerAuthorized = event => centerWindow && !centerWindow.isDestroyed() && event.sender === centerWindow.webContents && event.senderFrame === event.sender.mainFrame;
  ipcMain.handle('credits:state', event => { if (!centerAuthorized(event)) throw new Error('Unauthorized'); return centerState(); });
  ipcMain.handle('credits:action', async (event, name, value) => {
    if (!centerAuthorized(event)) throw new Error('Unauthorized');
    try {
      if (name === 'rescan') center.rescan();
      else if(name==='detect-connections'){
        const id=value?.provider;
        if(id!==undefined && (typeof id!=='string'||!Object.hasOwn(require('./catalog.cjs').providers,id)))return {ok:false};
        center.rescan();
        if(!id||id==='codex'){quota.setActive(true);quota.refresh();}
        if(id!=='codex' && (id?center.inventory.tools.some(t=>t.id===id&&center.access(t).query.canAttempt):center.enabled)){
          // Don't block the wizard on slow providers. Per-provider updates arrive via credits:state.
          center.refresh(id,{manual:!!id}).catch(()=>broadcast());
        }
      }
      else if(name==='copy-setup'){
        const prompt=require('./connection-capabilities.cjs').agentSetup(value?.provider,store.settings.language);
        if(!prompt)return {ok:false};
        clipboard.writeText(prompt);
      }
      else if (name === 'refresh') {
        const id = value?.provider;
        if (id && typeof id !== 'string') return { ok: false };
        if (id === 'codex' || !id) { quota.setActive(true); quota.refresh(); }
        await center.refresh(id, {manual:true});
      } else if (name === 'rule') center.setRule(value?.key, value?.rule);
      else if(name==='creative-expiry-settings')center.setCreativeExpiry(value?.provider,value?.threshold);
      else if(name==='monthly-rule')center.setMonthlyRule(value?.observationId,value?.itemId,value?.rule);
      else if(name==='user-dates')center.setUserDate(value);
      else if(name==='remove-user-dates')center.removeUserDate(value?.id);
      else if(name==='onboarding-complete')center.completeOnboarding();
      else if(name==='connection-preferences')center.setConnectionPreferences(value);
      else if(name==='recover-previous')await center.restorePrevious(value?.provider);
      else if(name==='native-connection')center.nativeAction(value?.action,value?.provider);
      else if(name==='subscription-route')center.setSubscriptionRoute(value?.provider,value?.route);
      else if(name==='connection-source'){
        const url=require('./connection-capabilities.cjs').connectionSource(value?.provider,value?.component);
        if(!url||!url.startsWith('https://'))return{ok:false};await shell.openExternal(url);
      }
      else if(name==='connect')await center.connect(value?.provider,value?.key,{replaceRecordId:value?.replaceRecordId||null});
      else if(name==='browser-link-pair'){if(!browserLink)return{ok:false};clipboard.writeText(await browserLink.pairingCode());}
      else if(name==='browser-link-reset'){if(!browserLink)return{ok:false};clipboard.writeText(await browserLink.resetPairing());}
      else if(name==='browser-link-disable'){if(browserLink)browserLink.disable();}
      else if(name==='browser-link-folder'){const error=await shell.openPath(browserExtensionRoot());if(error)return{ok:false};}
      else if(name==='browser-link-chrome'||name==='browser-link-edge'){
        const edge=name.endsWith('edge'),page=edge?'edge://extensions':'chrome://extensions';
        if(process.platform==='win32'){
          const tail=edge?'Microsoft/Edge/Application/msedge.exe':'Google/Chrome/Application/chrome.exe';
          const executable=[process.env.PROGRAMFILES,process.env['PROGRAMFILES(X86)'],process.env.LOCALAPPDATA].filter(Boolean).map(root=>path.join(root,tail)).find(p=>fs.existsSync(p));
          if(!executable)return{ok:false};const child=spawn(executable,['--new-tab',page],{windowsHide:true,detached:true,stdio:'ignore'});child.on('error',()=>{});child.unref();
        }else if(process.platform==='darwin'){const child=spawn('open',['-a',edge?'Microsoft Edge':'Google Chrome',page],{stdio:'ignore'});child.on('error',()=>{});}
        else return{ok:false};
      }
      else if(name==='credential-page'){
        const urls={zai:'https://bigmodel.cn/usercenter/proj-mgmt/apikeys',minimax:'https://platform.minimax.io/subscribe/token-plan',firecrawl:'https://www.firecrawl.dev/app/api-keys',tavily:'https://app.tavily.com/home',deepseek:'https://platform.deepseek.com/api_keys'};
        if(!Object.hasOwn(urls,value?.provider))return{ok:false};await shell.openExternal(urls[value.provider]);
      }
      else if(name==='policy-source'){const policy=policyFor(value?.provider);if(!policy)return{ok:false};await shell.openExternal(policy.url);}
      else if(name==='web-date-source'){const note=center.dateObservations.find(o=>o.id===value?.id);if(!note)return{ok:false};await shell.openExternal(note.sourceUrl);}
      else if (name === 'manual') center.addManual(value);
      else if (name === 'preferences') { if (typeof value?.enabled !== 'boolean' || typeof value?.reminders !== 'boolean') return { ok: false }; center.setPreferences(value); }
      else if (name === 'language') { if (!['zh-CN','en'].includes(value?.language)) return { ok: false }; return save({ language: value.language }); }
      else if (name === 'badge') { pinnedPanel = true; openPanel(true, true); }
      else return { ok: false };
      return { ok: true };
    } catch(error) { return { ok: false, error: ['login_required','invalid_credential','credential_storage_failed','credential_commit_partial','storage_failed','timeout','query_failed'].includes(error.message)?error.message:'operation_failed' }; }
  });
  center.on('state', broadcast);
  center.on('alert', alert => {
    if (demo || quitting || !center.enabled || !center.reminders) return;
    const providerName = center.inventory.tools.find(t => t.id === alert.provider)?.name || alert.provider;
    if (alert.kind === 'expiry_date_missing') {
      const plan = Number.isFinite(alert.amount);
      delivery.send({ ...alert, target: 'creative' }, {
        title: plan ? text(`${providerName} 套餐积分缺少到期日`, `${providerName} plan credit expiry is unknown`)
          : text(`${providerName} 积分到期分项待核实`, `${providerName} credit expiries need verification`),
        body: plan ? text(`还有 ${alert.amount} 套餐积分。请核实到期日，再到刻度补充日期。`,
          `${alert.amount} plan credits remain. Verify their expiry and add it in Gauge.`)
          : text('刻度没有读到会到期的积分分项。请在平台核对有效期，可在刻度补充核实提醒。',
            'Gauge could not read the expiring credit batches. Check their dates on the platform and add a verification reminder in Gauge.'),
        silent: true
      });
      return;
    }
    const observedNotice=observationNotice(alert,providerName,store.settings.language);
    const creativeExpiry=creativeExpiryRules.isCreative(alert.provider)&&(alert.kind==='expiry'||alert.scheduleKind==='expiry');
    const creativeRenewal=creativeExpiryRules.isCreative(alert.provider)&&!alert.daily&&
      (alert.scheduleKind==='reset'||alert.kind==='check_renewal');
    const prefix=creativeRenewal?`${providerName} · `:creativeExpiry?text('创作积分 · ','Creative credits · '):'';
    delivery.send({...alert,target:creativeExpiry||creativeRenewal?'creative':'center'}, { title: prefix+(observedNotice ? observedNotice.title : alert.kind === 'recovered' ? text('额度已恢复', 'Quota renewed') : alert.kind === 'check_renewal' ? alert.source==='policy'?alert.dateOnly?text('到了平台公布的恢复日期','Scheduled renewal date reached'):text('到了预计恢复时间','Expected renewal time reached'):text('到了你记录的恢复时间', 'Recorded renewal time reached') : alert.kind === 'reset_soon' ? text('额度即将周期重置', 'Quota reset approaching') : text('积分即将到期', 'Credits expiring')),
      body: observedNotice ? observedNotice.body : alert.kind === 'recovered' ? text(`${providerName} 的${alert.label}已核实恢复。可打开额度中心安排任务。`, `${providerName}: ${alert.labelEn} renewal verified. Open the credit center to plan work.`)
        : alert.kind === 'check_renewal' ? alert.source==='policy'?alert.dateOnly?text(`${providerName} 按本机日历已到平台公布的恢复日期。官方未说明具体时刻和时区，请刷新核实实际额度。`,`${providerName}: the published renewal date is today in your local calendar. The provider specifies no time or timezone; refresh to verify.`):text(`${providerName} 记录的账期时间为 ${new Date(alert.at).toLocaleString('zh-CN')}。请核实套餐积分是否到账；合计余额变化不单独证明恢复。`,`${providerName}: the recorded billing boundary is ${new Date(alert.at).toLocaleString('en')}. Verify the plan grant; a total balance change alone does not prove renewal.`):text(`${providerName} 已到你记录的恢复时间。请刷新核实实际到账，刻度尚未确认恢复。`, `${providerName}: your recorded renewal time has arrived. Refresh to verify the actual balance; renewal is not confirmed.`)
        : alert.kind === 'reset_soon' ? text(`${providerName} 的${alert.label}约 ${alert.minutes} 分钟后周期重置，可先安排待办任务。`, `${providerName}: ${alert.labelEn} resets in about ${alert.minutes} minutes. Plan pending work.`)
        : alert.stale ? text(`${providerName} 本人记录的到期时间在约 ${alert.hours} 小时后，请核实当前余额。`, `${providerName}: your recorded expiry is in about ${alert.hours} hours. Verify the current balance.`)
        : creativeExpiry ? text(`${providerName} 的${alert.label}将在约 ${alert.hours} 小时内到期。本批剩余 ${alert.amount} ${alert.unit==='percent'?'%':alert.unit==='requests'?'次':'积分'}，打开创作积分安排使用。`, `${providerName}: ${alert.labelEn} expires in about ${alert.hours} hours (${alert.amount} ${alert.unit||'credits'} in this batch). Open creative credits to plan work.`) : text(`${providerName} 的${alert.label}将在约 ${alert.hours} 小时内到期。打开额度中心查看。`, `${providerName}: ${alert.labelEn} expires in about ${alert.hours} hours. Open the credit center for details.`), silent: true });
  });
  quota.on('state', () => {
    syncMenuReading();
    center.updateCodex(quota.state(), quota.accountKey);
    processCreditReminders();
    processResetReminders();
    broadcast();
  });
  resetFeed.on('state', () => { processResetReminders(); broadcast(); });
  nativeTheme.on('updated', broadcast);
  powerMonitor.on('suspend', () => { quota.stop(); resetFeed.stop(); center.stop(); browserLink?.suspend(); badge.hide(); closePanel(); });
  powerMonitor.on('resume', () => { browserLink?.resume();updateVisibility(); quota.refresh(); center.stopped = false; center.start(); });
  screen.on('display-metrics-changed', layout);
  if (demo) {
    quota.setActive = () => {}; quota.refresh = async () => {};
    quota.status = 'ready'; quota.snapshot = require('./ui/demo-data.cjs')();
    cursor = { status: 'ready', reading: { fetchedAt: Date.now(), resetDate: 'Nov 25', pools: [
      { label: 'Cursor 模型', labelEn: 'Cursor Models', remaining: 74 },
      { label: '其他模型', labelEn: 'Other Models', remaining: 21 }
    ] } };
    host = { exists: true, foreground: true, anchored: true, x: 130, y: 620 };
    badge.once('ready-to-show', updateVisibility);
    panel.once('ready-to-show', () => openPanel(true, true));
    updateVisibility();
    if (process.platform === 'win32') observe();
  } else {
    center.start();
    if (!isolatedCenter && process.platform === 'darwin') {
      // The native observer polls every 150 ms. Offer recovery once at
      // startup, never on each poll or after the user closes this panel.
      panel.once('ready-to-show', () => {
        if (needsMacStartupPanel(store.settings, host)) openPanel(true, true);
      });
    }
    if (!isolatedCenter) {
      observe();
      if (process.platform === 'darwin') quota.setActive(true);
    }
    watchdog = setInterval(() => {
      syncMenuReading();
      if (['win32', 'darwin'].includes(process.platform) && lastHost && Date.now() - lastHost > 8000) { host = {}; updateVisibility(); observer?.kill(); lastHost = 0; }
      broadcast();
    }, 2000);
  }
  reminderTimer = setInterval(() => { processCreditReminders(); processResetReminders(); }, 30000);
  if (!demo && !isolatedCenter && process.platform === 'win32') desktopQuotaTimer = setInterval(() => { refreshDesktopQuotas(); refreshDevin(); }, 15000);
  if (!demo && !isolatedCenter) kiloTimer = setInterval(refreshKilo, 15000);
  activation.ready();
  if (shouldOpenCenterOnLaunch(process.platform, center.onboardingCompleted, process.argv, centerProfile)) openCenter();
  app.on('activate', () => isolatedCenter ? openCenter() : openPanel(true, true));
  if (isolatedCenter) {
    const report = { userData: app.getPath('userData'), isolated: true, toolCount: center.inventory.tools.length, recordCount: center.records.length, nativeObserverStarted: !!observer, modelRequests: false };
    fs.writeFileSync(path.join(app.getPath('userData'), 'acceptance-state.json'), JSON.stringify(report, null, 2));
  }
}
app.on('before-quit', () => {
  // Keyboard/menu quits bypass the tray action. Mac pause is synchronous so the
  // session marker is durable before teardown, without cancelling native quit.
  if (process.platform === 'darwin' && store?.settings.autostart && startup) {
    try { startup.pause(); } catch { }
  }
  quitting = true; center?.stop(); nativeMcp?.stop(); browserLink?.close(); delivery?.stop(); clearInterval(reminderTimer); clearInterval(watchdog); clearInterval(desktopQuotaTimer); clearInterval(kiloTimer); clearInterval(dragTimer); clearTimeout(leaveTimer); clearTimeout(hoverTimer); quota?.stop(); resetFeed?.stop(); observer?.kill(); tray?.destroy(); });
app.on('window-all-closed', () => { if (!quitting) app.quit(); });
