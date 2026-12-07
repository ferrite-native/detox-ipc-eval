'use strict';

const fs = require('node:fs');
const path = require('node:path');

function resolveAddonFilename() {
  const { platform, arch } = process;
  if (platform === 'win32' && arch === 'x64') {
    return 'detox-ipc.win32-x64-msvc.node';
  }
  if (platform === 'darwin' && arch === 'arm64') {
    return 'detox-ipc.darwin-arm64.node';
  }
  if (platform === 'linux' && arch === 'x64') {
    return 'detox-ipc.linux-x64-gnu.node';
  }
  throw new Error(
    `ERR_UNSUPPORTED_PLATFORM: @ferrite/detox-ipc ships prebuilt binaries for win32-x64-msvc, darwin-arm64, and linux-x64-gnu (detected ${platform}-${arch}).`
  );
}

const addonFilename = resolveAddonFilename();
const candidatePaths = [
  path.join(__dirname, addonFilename),
  path.join(__dirname, 'detox_napi.node'),
];

let resolvedAddonPath = null;
for (const candidate of candidatePaths) {
  if (fs.existsSync(candidate)) {
    resolvedAddonPath = candidate;
    break;
  }
}

if (!resolvedAddonPath) {
  throw new Error(
    `ERR_NATIVE_BINARY_NOT_FOUND: Expected native addon ${addonFilename} in ${__dirname}`
  );
}

const nativeBinding = require(resolvedAddonPath);

/**
 * High-integrity JS wrapper over native `DetoxRuntime` enforcing synchronous main-thread
 * cancellation tombstones on top of the Rust cancellation gate so even in-flight libuv
 * async wakeups queued microseconds prior to `cancelStream()` are dropped deterministically.
 */
class DetoxRuntime {
  constructor(inner) {
    this._inner = inner;
    this._cancelledStreams = new Set();
  }

  static init(options = {}) {
    const merged = {
      ...options,
      addonPath: options.addonPath || resolvedAddonPath,
    };
    const inner = nativeBinding.DetoxRuntime.init(merged);
    return new DetoxRuntime(inner);
  }

  enqueueTask(input) {
    return this._inner.enqueueTask(input);
  }

  claimNextTask(queueName = 'default', workerId = 'worker-0') {
    return this._inner.claimNextTask(queueName, workerId);
  }

  completeTask(taskId, workerId, succeeded, resultJson) {
    return this._inner.completeTask(taskId, workerId, Boolean(succeeded), resultJson);
  }

  appendLedgerEvent(sessionId, action, payloadJson) {
    return this._inner.appendLedgerEvent(sessionId, action, payloadJson);
  }

  querySessionRoutine(sessionId, sinceSeq = 0) {
    return this._inner.querySessionRoutine(sessionId, sinceSeq);
  }

  onCoalescedBatch(listener) {
    if (typeof listener !== 'function') {
      throw new TypeError('onCoalescedBatch expects a callback function');
    }
    return this._inner.onCoalescedBatch((batch) => {
      if (batch && !this._cancelledStreams.has(batch.stream_id)) {
        listener(batch);
      }
    });
  }

  pushStreamDelta(streamId, seq, delta) {
    if (this._cancelledStreams.has(streamId)) {
      throw new Error(`ERR_STREAM_CANCELLED: stream \`${streamId}\` was cancelled`);
    }
    return this._inner.pushStreamDelta(streamId, seq, delta);
  }

  finishStream(streamId) {
    if (this._cancelledStreams.has(streamId)) {
      return false;
    }
    return this._inner.finishStream(streamId);
  }

  cancelStream(streamId) {
    this._cancelledStreams.add(streamId);
    if (this._cancelledStreams.size > 16384) {
      const oldest = this._cancelledStreams.values().next().value;
      if (oldest !== undefined) {
        this._cancelledStreams.delete(oldest);
      }
    }
    return this._inner.cancelStream(streamId);
  }

  cancelWorkspaceScan(scanId) {
    return this._inner.cancelWorkspaceScan(scanId);
  }

  queryWorkspaceGraph(options) {
    return this._inner.queryWorkspaceGraph(options);
  }

  diagnostics() {
    return this._inner.diagnostics();
  }

  resetMetrics() {
    return this._inner.resetMetrics();
  }

  shutdown() {
    return this._inner.shutdown();
  }
}

module.exports = {
  DetoxRuntime,
  runGraphWorkerStdio: nativeBinding.runGraphWorkerStdio,
  isProcessAlive: nativeBinding.isProcessAlive,
  addonPath: resolvedAddonPath,
};
