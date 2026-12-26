'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
const source = fs.readFileSync('src/main.cjs', 'utf8');
const code = source.slice(source.indexOf('function macMenuReading('), source.indexOf('function refreshTray('));
const now = 1800000000000;
const read = vm.runInNewContext(code + 'macMenuReading');
const sample = () => ({status:'ready',snapshot:{fetchedAt:now,weekly:{remaining:79}}});
test('Mac menu shows the limiting active window including zero', () => {
  const s = sample();
  assert.equal(read(s, now), '79%');
  s.snapshot.fiveHour = {remaining:0};
  assert.equal(read(s,now),'0%');
  s.snapshot.fiveHour.resetsAt = now;
  assert.equal(read(s,now),'79%');
  s.snapshot.weekly.remaining = NaN;
  assert.equal(read(s,now),'');
});
test('Mac menu clears readings on disconnect, aging or account changes', () => {
  assert.equal(read(sample(),now+181000),'');
  for (const status of ['offline','account_changed','login_required','connecting']) {
    assert.equal(read({...sample(),status},now),'');
  }
});
test('Mac menu uses native status item with no permission API or account text', () => {
  let title = '';
  const state = sample();
  state.snapshot.fetchedAt = Date.now();
  const render = vm.runInNewContext(code + 'syncMenuReading', {
    process: {platform:'darwin'}, quitting:false, quota:{state:()=>state},
    tray:{isDestroyed:()=>false,getTitle:()=>title,setTitle:t=>{title=t;}}
  });
  render();assert.equal(title,'79%');
  state.status='offline';render();assert.equal(title,'');
});

test('macOS menu dismissal stays closed, explicit selection and Windows click still work', () => {
  const first = source.indexOf('function refreshTray()');
  const last = source.indexOf('function updateDrag()', first);
  const start = source.indexOf('  refreshTray();',source.indexOf('tray = new Tray('));
  const end = source.indexOf("  ipcMain.handle('gauge:state'",start);
  assert.ok(first > 0 && last > first && start > 0 && end > start);
  for (const platform of ['darwin', 'win32']) {
    let menu, trayClick, opens=0, centers=0;
    const ctx = {process:{platform},text:(_,en)=>en, store:{settings:{}}, pinnedPanel:false,
      Menu:{buildFromTemplate:items=>items},
      tray:{setToolTip(){},setContextMenu(items){menu=items;},on(name,fn){if(name==='click')trayClick=fn;}},
      openCenter(){centers++}, openPanel(){opens++}, resetPosition(){}};
    vm.runInNewContext(source.slice(first,last)+source.slice(start,end),ctx);
    trayClick?.();
    assert.equal(opens,platform === 'darwin'?0:1);
    menu.find(i=>i.label==='Open gauge').click();
    assert.equal(opens,platform === 'darwin'?1:2);
    menu.find(i=>i.label==='Credit center · All AI tools').click();
    assert.equal(centers,1);
  }
});
