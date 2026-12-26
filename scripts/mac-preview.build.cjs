'use strict';
// Same application code, with a separate macOS/TCC identity and profile.
const { build, version } = require('../package.json');
module.exports = {
  ...build,
  appId: 'com.aken.codexgauge.preview',
  productName: 'Codex Gauge Preview',
  extraMetadata: { gaugePreview: true, gaugeRpcDiagnostics: true, version },
  directories: { output: '.local/mac-preview-build' },
  mac: { ...build.mac, identity: '-', timestamp: 'none' },
  publish: null
};
