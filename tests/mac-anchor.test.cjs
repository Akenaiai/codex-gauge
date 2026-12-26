const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const { placeBadge } = require('../src/domain.cjs');
const source = fs.readFileSync('src/main.cjs', 'utf8');
test('Mac follows live anchor movement even with a saved legacy floating position', () => {
  const positions = [];
  const context = vm.createContext({
    process: { platform: 'darwin' }, drag: null,
    store: { settings: { topmost: true, floating: { x: 1800, y: 90 }, offset: { x: 0, y: 0 } } },
    host: { anchored: true, x: 130, y: 700 }, placeBadge,
    areaFor: () => ({ x: -1600, y: -900, width: 3520, height: 1980 }),
    badge: { setBounds: r => positions.push(r) }, panel: { isVisible: () => false }
  });
  vm.runInContext(source.slice(source.indexOf('function layout()'), source.indexOf('function updateVisibility()')), context);
  context.layout();
  context.host.x = -1400; context.host.y = -200; context.layout();
  assert.deepEqual(positions, [
    { x: 96, y: 654, width: 68, height: 36 },
    { x: -1434, y: -246, width: 68, height: 36 }
  ]);
});
function visibility(host) {
  const calls = [];
  const context = vm.createContext({
    quitting: false, demo: false, hadAnchor: true, forcedPanel: false, badgeRaisedAt: 0,
    host: { exists: true, anchored: true, foreground: true, minimized: false, platform: 'darwin', ...host },
    store: { settings: { topmost: true, floating: { x: 1800, y: 90 }, resetNews: true } },
    layout() { calls.push('layout'); }, closePanel() {},
    badge: { isVisible: () => false, showInactive() { calls.push('show'); }, hide() { calls.push('hide'); }, moveTop() {} },
    panel: { isVisible: () => false }, quota: { setActive() {} }, resetFeed: { setActive() {} }
  });
  vm.runInContext(source.slice(source.indexOf('function updateVisibility()'), source.indexOf('function openPanel(')), context);
  context.updateVisibility();
  return calls;
}
test('Mac hides stale or missing anchors instead of falling back to the desktop', () => {
  assert.deepEqual(visibility({ anchored: false }), ['hide']);
  assert.deepEqual(visibility({ exists: false }), ['hide']);
});
test('Mac hides on minimize and foreground loss even with a legacy topmost setting', () => {
  assert.deepEqual(visibility({ minimized: true }), ['hide']);
  assert.deepEqual(visibility({ foreground: false }), ['hide']);
  assert.deepEqual(visibility({}), ['layout', 'show']);
});
test('Mac does not launch an accessibility observer before explicit in-app enablement', () => {
  let spawned = false;
  const context = vm.createContext({
    process: { platform: 'darwin' }, store: { settings: { macAnchorEnabled: false } },
    updateVisibility() {}, broadcast() {}, spawn() { spawned = true; }
  });
  vm.runInContext(source.slice(source.indexOf('function observe()'), source.indexOf('async function checkUpdate(')), context);
  context.observe();
  assert.equal(spawned, false);
  assert.equal(context.host.accessibilityRequired, true);
  assert.equal(context.host.anchored, false);
});
test('Mac reads anchors in the authorized main process without spawning a separate AX client', () => {
  let poll, stopped = false, reads = 0;
  const context = vm.createContext({
    process: { platform: 'darwin', pid: 42, resourcesPath: '/app/Resources' }, app: { isPackaged: true },
    store: { settings: { macAnchorEnabled: true } }, hostGeneration: 0, helperRetries: 0, demo: false,
    hadAnchor: false, quitting: false, observer: null, path: require('node:path').posix,
    require(filename) {
      assert.equal(filename, '/app/Resources/native/GaugeHostMac.node');
      return { read(pid) { assert.equal(pid, 42); reads++; return JSON.stringify({ exists: true, anchored: true, x: 120, y: 700 }); }, stop() { stopped = true; } };
    },
    setInterval(fn) { poll = fn; return 1; }, clearInterval() {},
    updateVisibility() {}, broadcast() {},
    spawn() { assert.fail('Mac AX client must not be a separate process'); }
  });
  vm.runInContext(source.slice(source.indexOf('function observe()'), source.indexOf('async function checkUpdate(')), context);
  context.observe(); poll();
  assert.equal(reads, 2); assert.equal(context.host.anchored, true);
  context.observer.kill(); assert.equal(stopped, true);
});

test('Mac restores access to the panel if permission is missing after restart', () => {
  const start = source.indexOf('function needsMacStartupPanel(');
  const decide = vm.runInNewContext(source.slice(start, source.indexOf('async function start()', start)) + 'needsMacStartupPanel');
  assert.equal(decide({macAnchorEnabled:false}, {}), true);
  assert.equal(decide({macAnchorEnabled:true}, {windowFollowing:true, accessibilityRequired:true}), false);
  assert.equal(decide({macAnchorEnabled:true}, {accessibilityRequired:true, reason:'permission'}), true);
  assert.equal(decide({macAnchorEnabled:true}, {reason:'observer_failed'}), true);
  assert.equal(decide({macAnchorEnabled:true}, {anchored:true}), false);
  assert.equal(decide({macAnchorEnabled:true}, {reason:'background'}), false);
});

test('Window-edge mode follows an unprivileged host, never a hidden or background host', () => {
  const edge = { anchored:false, windowFollowing:true, accessibilityRequired:true };
  assert.deepEqual(visibility(edge), ['layout','show']);
  for (const change of [{minimized:true},{foreground:false},{exists:false},{windowFollowing:false}]) {
    assert.deepEqual(visibility({...edge,...change}), ['hide']);
  }
});
test('Drags in window mode are independent of the true avatar and stay on the host', () => {
  const {cleanSettings,clampRect}=require('../src/domain.cjs');
  const s=cleanSettings({offset:{x:50,y:4},windowOffset:{x:12,y:-4}});
  const boxes=[];
  const h={anchored:false,windowFollowing:true,platform:'darwin',footer:true,x:297,y:577,windowFrame:{x:100,y:100,width:800,height:500}};
  const context=vm.createContext({process:{platform:'darwin'},drag:null,store:{settings:s},host:h,placeBadge,clampRect,
    areaFor:()=>({x:0,y:0,width:1920,height:1080}),badge:{setBounds:r=>boxes.push([r.x,r.y])},panel:{isVisible:()=>false}});
  vm.runInContext(source.slice(source.indexOf('function layout()'),source.indexOf('function updateVisibility()')),context);
  context.layout();
  h.x+=80;h.windowFrame.x+=80;context.layout();
  s.windowOffset={x:900,y:900};context.layout();
  Object.assign(h,{anchored:true,windowFollowing:false,footer:false,x:218,y:548});context.layout();
  assert.deepEqual(boxes,[[235,555],[315,555],[912,564],[234,506]]);
});

test('Mac account row uses the Windows meter size and trailing inset, regardless of display origin', () => {
  const work={x:-1440,y:0,width:1440,height:960};
  const row={x:-1145,y:937,footer:true,compact:true};
  assert.deepEqual(placeBadge(row,work),{x:-1219,y:919,width:68,height:36});
  assert.deepEqual(placeBadge(row,work),placeBadge({...row,compact:false},work));
  assert.deepEqual(placeBadge({...row,footer:false,x:-1435},work),{x:-1440,y:891,width:68,height:36});
});

test('Mac window estimate clears the entire first control, including when the alert expands', () => {
  const work = {x:0,y:0,width:1920,height:1080};
  const box = placeBadge({footer:true,x:197,y:969},work);
  const firstControl = {x:204.5,width:36};
  assert.equal(box.x,123);
  assert.ok(box.x + box.width <= firstControl.x - 13);
  assert.ok(box.x >= 72 + 32);
  assert.equal(box.y + box.height/2, 969);
  assert.equal(box.height,36);
  // With a measured wider row, preserve its actual trailing position.
  assert.equal(placeBadge({footer:true,x:295,y:969},work).x,221);
});
