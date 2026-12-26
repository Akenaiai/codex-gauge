'use strict';
const fs = require('node:fs');
const { Rpc, findCli } = require('./cli.cjs');
const methods = new Set(['initialize', 'thread/start', 'mcpServerStatus/list', 'mcpServer/tool/call']);
const servers = new Set(['recraft', 'runway', 'kling', 'lovart', 'suno']);
let sequence = 0;

// Opt-in Preview diagnostics: never persist parameters, identities, or RPC bodies.
function diagnosticFactory(trace, makeRpc = () => new Rpc(findCli())) {
  return () => {
    const rpc = makeRpc(), instance = ++sequence;
    const emit = data => { try { trace({ instance, time: Date.now(), ...data }); } catch {} };
    const start = rpc.start.bind(rpc);
    rpc.start = () => {
      start();
      rpc.reader?.on('line', line => {
        if (line.length > 2000000) emit({ stage: 'oversized_response', bytes: Buffer.byteLength(line) });
      });
    };
    const call = rpc.call.bind(rpc);
    rpc.call = async (method, params, ...rest) => {
      const server = servers.has(params?.serverName || params?.server) ? params.serverName || params.server : null;
      const context = { method: methods.has(method) ? method : 'other', server };
      const started = Date.now(); emit({ ...context, stage: 'request' });
      try {
        const result = await call(method, params, ...rest);
        const state = method === 'mcpServerStatus/list' ? result?.data?.find(s => s.name === server) : null;
        const info = state ? {
          auth: ['unknown', 'unsupported', 'notLoggedIn', 'bearerToken', 'oAuth'].includes(state.authStatus) ? state.authStatus : 'other',
          runtime: ['connected', 'authenticationRequired', 'disabled', 'failed', 'cancelled'].includes(state.runtimeStatus) ? state.runtimeStatus : 'absent_or_other',
          toolCount: Object.keys(state.tools || {}).length
        } : {};
        emit({ ...context, stage: 'response', elapsedMs: Date.now() - started, ...info });
        return result;
      } catch (error) {
        emit({ ...context, stage: 'error', elapsedMs: Date.now() - started,
          error: ['timeout', 'rpc_failed', 'disconnected'].includes(error.message) ? error.message : 'query_failed' });
        throw error;
      }
    };
    return rpc;
  };
}
function boundedFileTrace(file) {
  return event => {
    if (fs.existsSync(file) && fs.statSync(file).size >= 256 * 1024) return;
    fs.appendFileSync(file, JSON.stringify(event) + '\n', { mode: 0o600 });
  };
}
module.exports = { diagnosticFactory, boundedFileTrace };
