'use strict';

const fs = require('node:fs');
const path = require('node:path');

const SUPPORTED_PLATFORMS = Object.freeze([
  'win32-x64',
  'darwin-arm64',
  'darwin-x64',
  'linux-x64',
  'linux-arm64',
]);

function isSupportedPlatform(platform = process.platform, arch = process.arch) {
  return SUPPORTED_PLATFORMS.includes(`${platform}-${arch}`);
}

function resolveAddonFilename(platform = process.platform, arch = process.arch) {
  if (platform === 'win32' && arch === 'x64') {
    return 'detox-ipc.win32-x64-msvc.node';
  }
  if (platform === 'darwin' && arch === 'arm64') {
    return 'detox-ipc.darwin-arm64.node';
  }
  if (platform === 'darwin' && arch === 'x64') {
    return 'detox-ipc.darwin-x64.node';
  }
  if (platform === 'linux' && arch === 'x64') {
    return 'detox-ipc.linux-x64-gnu.node';
  }
  if (platform === 'linux' && arch === 'arm64') {
    return 'detox-ipc.linux-arm64-gnu.node';
  }
  throw new Error(
    `ERR_UNSUPPORTED_PLATFORM: @ferrite/detox-ipc ships prebuilt binaries for win32-x64-msvc, darwin-arm64, darwin-x64, linux-x64-gnu, and linux-arm64-gnu (detected ${platform}-${arch}).`
  );
}

const ASAR_SEGMENT_RE = /app\.asar([/\\])/i;

/**
 * Inside packaged Electron ASAR archives, `ELECTRON_RUN_AS_NODE=1` child workers disable
 * Electron's virtual `app.asar` filesystem patch. Always check the real unpacked filesystem
 * path (`app.asar.unpacked`) FIRST before falling back to the raw `__dirname` path.
 */
function buildAddonCandidatePaths(baseDir, addonFilename) {
  const rawCandidates = [
    path.join(baseDir, addonFilename),
    path.join(baseDir, 'detox_napi.node'),
  ];
  const candidates = [];
  for (const candidate of rawCandidates) {
    if (ASAR_SEGMENT_RE.test(candidate)) {
      candidates.push(candidate.replace(ASAR_SEGMENT_RE, 'app.asar.unpacked$1'));
    }
    candidates.push(candidate);
  }
  return candidates;
}

function normalizeAddonPath(candidatePath, existsFn = fs.existsSync) {
  if (typeof candidatePath === 'string' && ASAR_SEGMENT_RE.test(candidatePath)) {
    const unpacked = candidatePath.replace(ASAR_SEGMENT_RE, 'app.asar.unpacked$1');
    if (existsFn(unpacked)) {
      return unpacked;
    }
  }
  return candidatePath;
}

let resolvedAddonPath = null;
let nativeBinding = null;
let nativeLoadError = null;

try {
  const addonFilename = resolveAddonFilename();
  const candidatePaths = buildAddonCandidatePaths(__dirname, addonFilename);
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
  nativeBinding = require(resolvedAddonPath);
} catch (err) {
  nativeLoadError = err;
}

function ensureNativeBinding() {
  if (!nativeBinding) {
    throw nativeLoadError || new Error('ERR_NATIVE_BINARY_NOT_FOUND: Native binding unavailable');
  }
  return nativeBinding;
}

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
    const binding = ensureNativeBinding();
    const effectiveAddonPath = normalizeAddonPath(options.addonPath || resolvedAddonPath);
    const merged = {
      ...options,
      addonPath: effectiveAddonPath,
    };
    const inner = binding.DetoxRuntime.init(merged);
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
  runGraphWorkerStdio: nativeBinding
    ? nativeBinding.runGraphWorkerStdio
    : () => ensureNativeBinding().runGraphWorkerStdio(),
  isProcessAlive: nativeBinding
    ? nativeBinding.isProcessAlive
    : (pid) => ensureNativeBinding().isProcessAlive(pid),
  addonPath: resolvedAddonPath,
  isSupportedPlatform,
  supportedPlatforms: SUPPORTED_PLATFORMS,
  _buildAddonCandidatePaths: buildAddonCandidatePaths,
  _normalizeAddonPath: normalizeAddonPath,
};
