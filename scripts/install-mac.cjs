'use strict';
// This helper is run by Install.command. It never changes Gatekeeper or the keychain.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { createInterface } = require('node:readline/promises');
const root = path.resolve(__dirname, '..');
const pkg = require('../package.json');
const name = 'Codex Gauge.app';
const appId = 'com.aken.codexgauge';
const blocked = message => { throw new Error(message); };
const exists = p => !!fs.lstatSync(p, { throwIfNoEntry: false });
const digest = p => createHash('sha256').update(fs.readFileSync(p)).digest('hex');

function run(command, args, {cwd = root, quiet = false, seconds = 600, env = process.env} = {}) {
  const result = spawnSync(command, args, { cwd, env, encoding:'utf8',
    stdio:quiet ? 'pipe' : 'inherit', timeout:seconds*1000, maxBuffer:4*1024*1024 });
  if (result.status !== 0) blocked(path.basename(command) + ' 失败 / failed. See docs/MAC.md');
  return (result.stdout || '').trim();
}
function bundleValue(app, key) {
  return run('/usr/libexec/PlistBuddy', ['-c','Print :' + key, path.join(app,'Contents/Info.plist')], {quiet:true});
}
function checkTarget(target) {
  if (!exists(target)) return false;
  if (!fs.lstatSync(target).isDirectory() || !exists(path.join(target, 'Contents/Info.plist')) ||
      bundleValue(target,'CFBundleIdentifier') !== appId) {
    blocked('同名项目不是刻度，已保留。 / Different app or link at the destination. Nothing replaced.');
  }
  return true;
}
function verify(app, cwd) {
  if (bundleValue(app,'CFBundleIdentifier') !== appId ||
      bundleValue(app,'CFBundleShortVersionString') !== pkg.version) blocked('版本或应用标识不匹配 / Incorrect build identity.');
  run('/usr/bin/codesign',['--verify','--deep','--strict',app]);
  run(process.execPath,['scripts/verify-package.cjs',path.join(app,'Contents/Resources'),'darwin'],{cwd});
}
function ensureClosed() {
  const r = spawnSync('/usr/bin/pgrep',['-u',String(process.getuid()),'-x','Codex Gauge'],{stdio:'ignore'});
  if (r.status!==1) blocked('请从菜单栏退出刻度后重试。 / Quit Codex Gauge from the menu bar, then retry.');
}
// Convert the checked-in icon locally so the build needs no icon helper download.
function localIcon(cwd, tmp) {
  const dir=path.join(tmp,'Gauge.iconset');
  fs.mkdirSync(dir);
  for (const size of [16,32,128,256,512]) {
    for (const scale of [1,2]) {
      const pixels=size*scale;
      if (pixels>512) continue;
      const filename='icon_'+size+'x'+size+(scale===2?'@2x':'')+'.png';
      run('/usr/bin/sips',['-z',String(pixels),String(pixels),path.join(cwd,'assets/icon.png'),
        '--out',path.join(dir,filename)],{quiet:true});
    }
  }
  const icon=path.join(tmp,'Gauge.icns');
  run('/usr/bin/iconutil',['-c','icns',dir,'-o',icon]);
  return icon;
}
function runtime(cwd, tmp) {
  const version = pkg.devDependencies.electron;
  const filename = 'electron-v'+version+'-darwin-arm64.zip';
  const expected = JSON.parse(fs.readFileSync(path.join(cwd,'node_modules/electron/checksums.json'),'utf8'))[filename];
  if (!/^[0-9a-f]{64}$/.test(expected||'')) blocked('缺少官方校验值 / Missing runtime checksum.');
  const cache = path.join(os.homedir(),'Library/Caches/CodexGaugeBuild');
  const cached = path.join(cache,filename);
  const archive = path.join(tmp,filename);
  if (exists(cached) && fs.lstatSync(cached).isFile()) fs.copyFileSync(cached,archive);
  if (!exists(archive) || digest(archive)!==expected) {
    const downloads = ['https://github.com/electron/electron/releases/download/v'+version+'/',
      'https://npmmirror.com/mirrors/electron/'+version+'/'];
    let ok = false;
    for (const url of downloads) {
      console.log('Electron '+version+' · '+new URL(url).hostname);
      const r = spawnSync('/usr/bin/curl',['-q','--fail','--silent','--show-error','--location',
        '--proto','=https','--proto-redir','=https','--connect-timeout','15','--speed-limit','65536','--speed-time','20','--max-time','240','-o',archive,url+filename],{stdio:'inherit'});
      if (r.status!==0) continue;
      if (digest(archive)!==expected) blocked('校验失败，已停止。 / SHA-256 mismatch. Install stopped.');
      ok = true; break;
    }
    if (!ok) blocked('无法下载 Electron，请检查网络后重试。 / Electron download failed. Check the network and retry.');
    try {
      fs.mkdirSync(cache,{recursive:true,mode:0o700});
      if (!fs.lstatSync(cache).isSymbolicLink()) {
        const part=cached+'.'+process.pid;
        fs.copyFileSync(archive,part,fs.constants.COPYFILE_EXCL);
        fs.renameSync(part,cached);
      }
    } catch { console.log('跳过缓存 / Cache unavailable.'); }
  }
  const folder=path.join(tmp,'runtime');
  run('/usr/bin/ditto',['-x','-k',archive,folder]);
  return folder;
}
async function main() {
  const args=process.argv.slice(2);
  if (args.some(x=>!['--no-launch','--replace'].includes(x))) blocked('Usage: Install.command [--no-launch] [--replace]');
  if (process.platform!=='darwin'||process.arch!=='arm64'||process.getuid()===0) blocked('Use a non-root Apple Silicon account.');
  const apps=path.join(os.homedir(),'Applications');
  fs.mkdirSync(apps,{recursive:true});
  if (!fs.lstatSync(apps).isDirectory()) blocked('用户应用目录不可用 / Expected a regular Applications directory.');
  const target=path.join(apps,name);
  const replacing=checkTarget(target);
  ensureClosed();
  if (replacing && !args.includes('--replace')) {
    if (!process.stdin.isTTY) blocked('检测到旧版，请在终端确认。 / Confirm replacement in Terminal.');
    const rl=createInterface({input:process.stdin,output:process.stdout});
    try {
      const answer=await rl.question('将备份并更新用户目录中的刻度。继续？ / Back up and replace your existing build? [y/N] ');
      if (!/^y(es)?$/i.test(answer.trim())) return console.log('已取消 / Cancelled.');
    } finally { rl.close(); }
  }
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'gauge-local-'));
  let stage;
  try {
    const cwd=path.join(tmp,'source');
    fs.mkdirSync(cwd);
    for (const item of ['package.json','package-lock.json','.npmrc','LICENSE','THIRD_PARTY_NOTICES.md',
        'src','scripts','native','assets','browser-extension']) {
      fs.cpSync(path.join(root,item),path.join(cwd,item),{recursive:true,filter:file=>{
        if (fs.lstatSync(file).isSymbolicLink()) blocked('源码中有链接，请使用原始源码包。 / Unexpected source symlink.');
        return !['bin','.DS_Store','.env','node_modules','.local'].includes(path.basename(file));
      }});
    }
    console.log('[1/4] 安装锁定依赖 / Installing locked dependencies');
    run('npm',['ci','--ignore-scripts','--include=dev','--no-audit','--no-fund','--prefer-offline'],{cwd});
    console.log('[2/4] 编译 Mac 组件 / Compiling native helpers');
    run(process.execPath,['scripts/build-native.cjs'],{cwd});
    console.log('[3/4] 校验运行库并构建 / Verifying runtime and building');
    const dist=runtime(cwd,tmp);
    const env={PATH:process.env.PATH,HOME:os.homedir(),LANG:process.env.LANG||'en_US.UTF-8',
      TMPDIR:os.tmpdir(),CSC_IDENTITY_AUTO_DISCOVERY:'false'};
    run(path.join(cwd,'node_modules/.bin/electron-builder'),['--mac','dir','--arm64','--publish','never',
      '--config.electronDist='+dist,'--config.mac.icon='+localIcon(cwd,tmp),'--config.mac.identity=-','--config.mac.timestamp=none','--config.npmRebuild=false'],{cwd,env});
    console.log('[4/4] 验证并安装 / Checking and installing');
    stage=fs.mkdtempSync(path.join(apps,'.gauge-install-'));
    const fresh=path.join(stage,name);
    run('/usr/bin/ditto',[path.join(cwd,'dist/mac-arm64',name),fresh]);
    verify(fresh,cwd);
    ensureClosed();
    if (checkTarget(target)!==replacing) blocked('安装位置发生变化 / Destination changed. Please retry.');
    let backup;
    if (replacing) {
      backup=fs.mkdtempSync(path.join(apps,'Codex Gauge Backup '));
      fs.renameSync(target,path.join(backup,name));
    }
    try { fs.renameSync(fresh,target); }
    catch (err) {
      if (backup && !exists(target)) fs.renameSync(path.join(backup,name),target);
      throw err;
    }
    console.log('安装完成 / Installed: ~/Applications/'+name+' · '+pkg.version);
    if (backup) console.log('旧版备份 / Backup: ~/Applications/'+path.basename(backup));
    if (!args.includes('--no-launch')) {
      const opened=spawnSync('/usr/bin/open',[target,'--args','--credit-center'],{stdio:'inherit'});
      if (opened.status!==0) blocked('安装已完成，请从用户应用目录打开。 / Installed. Open it from your Applications folder.');
    }
  } finally {
    if (stage) fs.rmSync(stage,{recursive:true,force:true});
    fs.rmSync(tmp,{recursive:true,force:true});
  }
}
main().catch(e=>{ console.error(e.message); process.exitCode=1; });
