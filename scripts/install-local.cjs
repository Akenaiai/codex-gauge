'use strict';
// Build in a private staging directory. Never run npm ci in the user's checkout.
const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const exe = 'Codex Gauge.exe';
const exists = file => !!fs.lstatSync(file, {throwIfNoEntry:false});
function run(command, args, cwd, extra={}) {
  const env = {...process.env, CSC_IDENTITY_AUTO_DISCOVERY:'false', ...extra};
  delete env.NODE_OPTIONS;
  delete env.NODE_PATH;
  const result = spawnSync(command, args, {cwd, env, windowsHide:true, stdio:'inherit'});
  if (result.status !== 0) throw Error('Failed: ' + path.basename(command) + ' ' + args[0]);
}
function build(stage, npm) {
  for (const name of ['package.json','package-lock.json','.npmrc','LICENSE','THIRD_PARTY_NOTICES.md',
    'src','scripts','native','assets','browser-extension']) {
    fs.cpSync(path.join(root,name),path.join(stage,name),{recursive:true,filter:file=>{
      if (fs.lstatSync(file).isSymbolicLink()) throw Error('Unexpected source link');
      return !['bin','node_modules','.local','.env'].includes(path.basename(file));
    }});
  }
  run(process.execPath,[npm,'ci','--ignore-scripts','--include=dev','--no-audit','--no-fund','--prefer-offline'],stage);
  run(process.execPath,['scripts/build-native.cjs'],stage);
  run(process.execPath,['node_modules/electron-builder/cli.js','--win','dir','--x64','--publish','never','--config.npmRebuild=false'],stage);
  return path.join(stage,'dist','win-unpacked');
}
function installWindows({programs,menu,npm,compile=build}) {
  const target = path.join(programs,'Codex Gauge Source');
  const shortcut = path.join(menu,'Codex Gauge (Source).lnk');
  if (exists(target) || exists(shortcut) || exists(path.join(programs,'Codex Gauge',exe))) {
    throw Error('已发现刻度或同名位置，未覆盖。请先核对已有版本。 / Existing installation or path. Nothing replaced.');
  }
  fs.mkdirSync(programs,{recursive:true});
  fs.mkdirSync(menu,{recursive:true});
  const stage=fs.mkdtempSync(path.join(programs,'.gauge-build-'));
  const file=path.join(target,exe);
  try {
    const output=compile(stage,npm);
    for (const name of [exe,'resources/app.asar']) {
      if (!fs.lstatSync(path.join(output,name)).isFile()) throw Error('Incomplete build');
    }
    if (exists(target) || exists(shortcut)) throw Error('Destination changed');
    fs.renameSync(output,target);
    try {
      run(path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe'),
        ['-NoProfile','-NonInteractive','-Command',[
          "$ErrorActionPreference='Stop'",
          '$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:GAUGE_LINK)',
          '$s.TargetPath=$env:GAUGE_APP', '$s.Arguments="--credit-center"',
          '$s.WorkingDirectory=Split-Path -Parent $env:GAUGE_APP', '$s.Save()'
        ].join(';')],stage,{GAUGE_LINK:shortcut,GAUGE_APP:file});
      if (!exists(shortcut)) throw Error('Missing shortcut');
    } catch (error) {
      throw Error('Built at '+file+' but Start menu shortcut failed: '+error.message);
    }
    return file;
  } finally {
    fs.rmSync(stage,{recursive:true,force:true,maxRetries:3});
  }
}
async function main(args) {
  if(args.some(a=>a!=='--no-launch')) throw Error('Usage: npm run install:local [-- --no-launch]');
  if(process.platform==='darwin')return run('/bin/bash',['Install.command',...args],root);
  if(process.platform!=='win32'||process.arch!=='x64')throw Error('Use Windows x64 or Apple Silicon macOS.');
  const [major,minor]=process.versions.node.split('.').map(Number);
  const npm=process.env.npm_execpath;
  if(major<22||major===22&&minor<12||!npm||!path.isAbsolute(npm))throw Error('Run npm run install:local using Node.js 22.12+ and npm.');
  const file=installWindows({programs:path.join(process.env.LOCALAPPDATA,'Programs'),
    menu:path.join(process.env.APPDATA,'Microsoft/Windows/Start Menu/Programs'),npm});
  console.log('Installed:',file);
  if(!args.includes('--no-launch')){
    const child=spawn(file,['--credit-center'],{detached:true,stdio:'ignore',cwd:path.dirname(file)});
    child.on('error',err=>{console.error(err.message);process.exitCode=1;});
    child.unref();
  }
}
if(require.main===module)main(process.argv.slice(2)).catch(err=>{console.error(err.message);process.exitCode=1;});
module.exports={installWindows};
