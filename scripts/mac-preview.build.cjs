'use strict';
// Same application code, with a separate macOS/TCC identity and profile.
const { build, version } = require('../package.json');
module.exports = {
  ...build,
  appId: 'com.aken.codexgauge.preview049',
  productName: 'Codex Gauge 049',
  extraMetadata: { gaugePreview: true, gaugeRpcDiagnostics: false, version },
  directories: { output: '.local/mac-preview-build' },
  mac: { ...build.mac, identity: '-', timestamp: 'none' },
  publish: null
};
