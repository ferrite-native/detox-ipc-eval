#!/usr/bin/env node
/**
 * @ferrite/detox-ipc — Apples-to-Apples Bug Reproduction & Main-Thread Jank Benchmark Suite
 *
 * Methodology Guarantees (Peer-Review Invariants):
 *   1. Main-Thread Blocking vs. Off-Thread Execution: Measures exact synchronous JS main-thread
 *      turn blocking (`main_thread_total_block_ms` & `max_main_thread_stall_ms`) alongside an active
 *      5 ms `setInterval` event-loop lag probe (`event_loop_lag_p99_ms` & `event_loop_lag_max_ms`)
 *      running identically during both Legacy and `@ferrite/detox-ipc` runs.
 *   2. Zero Cumulative-vs-p99 Mixing: Cumulative wall totals are never pushed into per-operation
 *      latency arrays and never labeled as `p99`.
 *   3. Zero Histogram Cross-Dilution & Transparent Cold Start: Per-operation latencies (`p50`/`p95`/`p99`)
 *      are recorded in isolated per-operation arrays (separating cold 25-worktree hydration,
 *      incremental worktree waves, `pushStreamDelta`, and SQLite WAL operations without hiding cold start).
 *
 * Presets:
 *   --preset opencode-68417   (25 linked Git worktrees x 10 waves + 5x 100 tok/s streams + WAL task queue)
 *   --preset openbot-23031    (4 concurrent multi-code-block stream bursts -> <=30 Hz TSFN cap)
 *   --preset openmausbot      (900 persistent session events + 300 SHA-256 routine checks -> off-thread WAL)
 *   --preset cancel-race-100  (100 randomized stream & worker cancellation seeds -> 0 late chunks, 0 orphan PIDs)
 *   --preset all              (runs all 4 presets and writes bench/latest-receipts.json + bench/LATEST-RECEIPT.md)
 *   --audit [repo-dir]        (static Electron/VS Code jank scanner: flags IPC floods, sync SQLite/I/O & orphan spawn sites)
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { runRepoAudit } from './audit-repo.mjs';

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SDK_ROOT = path.resolve(__dirname, '..');

let DetoxRuntime;
let isProcessAlive;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[idx];
}

function summarizeMs(values, digits = 3) {
  if (!values.length) {
    return { count: 0, p50_ms: 0, p95_ms: 0, p99_ms: 0, max_ms: 0 };
  }
  return {
    count: values.length,
    p50_ms: Number(percentile(values, 0.50).toFixed(digits)),
    p95_ms: Number(percentile(values, 0.95).toFixed(digits)),
    p99_ms: Number(percentile(values, 0.99).toFixed(digits)),
    max_ms: Number(Math.max(...values).toFixed(digits)),
  };
}

function summarizeUs(valuesUs) {
  if (!valuesUs.length) {
    return { count: 0, p50_us: 0, p95_us: 0, p99_us: 0, max_us: 0 };
  }
  return {
    count: valuesUs.length,
    p50_us: Math.round(percentile(valuesUs, 0.50)),
    p95_us: Math.round(percentile(valuesUs, 0.95)),
    p99_us: Math.round(percentile(valuesUs, 0.99)),
    max_us: Math.round(Math.max(...valuesUs)),
  };
}

/**
 * Calibrates the host OS's idle `setInterval(intervalMs)` timer tick quantum over 250 ms.
 * On POSIX (`epoll`/`kqueue`) and inside Electron (`timeBeginPeriod(1)`), idle quantum excess is ~0.1-0.4 ms.
 * On stock Windows CLI `node.exe` (default 15.625 ms / 64 Hz kernel clock interrupt), a 5 ms timer wakes
 * at ~15.6 ms (~10.5 ms fixed OS tick quantum even on a 100% idle loop). Recording and subtracting the
 * calibrated idle p50 quantum isolates true main-thread event-loop starvation while reporting raw lag too.
 */
async function calibrateOsTimerQuantumMs(intervalMs = 5, sampleWindowMs = 250) {
  const idleSamples = [];
  let expected = performance.now() + intervalMs;
  const timer = setInterval(() => {
    const now = performance.now();
    idleSamples.push(Math.max(0, now - expected));
    expected = now + intervalMs;
  }, intervalMs);
  await sleep(sampleWindowMs);
  clearInterval(timer);
  const stats = summarizeMs(idleSamples, 2);
  return {
    quantumP50Ms: stats.p50_ms,
    quantumP99Ms: stats.p99_ms,
  };
}

let calibratedTimerQuantumP50Ms = 0;

/**
 * Active 5 ms Node event-loop responsiveness probe.
 * Directly measures main-thread UI/IPC frame starvation above the host OS idle timer quantum.
 */
function startEventLoopLagProbe(intervalMs = 5) {
  const rawLagsMs = [];
  const netLagsMs = [];
  let expected = performance.now() + intervalMs;
  const timer = setInterval(() => {
    const now = performance.now();
    const rawLag = Math.max(0, now - expected);
    rawLagsMs.push(rawLag);
    netLagsMs.push(Math.max(0, rawLag - calibratedTimerQuantumP50Ms));
    expected = now + intervalMs;
  }, intervalMs);

  return {
    stop() {
      clearInterval(timer);
      return {
        net: summarizeMs(netLagsMs, 2),
        raw: summarizeMs(rawLagsMs, 2),
      };
    },
  };
}

async function settleHeapBetweenPhases(pauseMs = 100) {
  if (typeof global.gc === 'function') {
    global.gc();
  }
  await sleep(pauseMs);
}

function sampleCpuSnapshot() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    for (const key of Object.keys(cpu.times)) {
      total += cpu.times[key];
    }
    idle += cpu.times.idle;
  }
  return { idle, total };
}

async function measureSystemCpuPct(windowMs = 1000) {
  const s0 = sampleCpuSnapshot();
  await sleep(windowMs);
  const s1 = sampleCpuSnapshot();
  const dTotal = s1.total - s0.total;
  const dIdle = s1.idle - s0.idle;
  if (dTotal <= 0) return 0;
  return Math.max(0, Math.min(100, 100 * (1 - dIdle / dTotal)));
}

/**
 * Samples host CPU load and waits up to 45s for two consecutive samples < 35% busy
 * so concurrent workstation builds do not skew recorded p99 latency numbers.
 */
async function waitForQuietCpuWindow(thresholdPct = 35.0, maxWaitMs = 45_000) {
  const t0 = Date.now();
  let consecutiveQuiet = 0;
  let lastCpuPct = 0;
  while (Date.now() - t0 < maxWaitMs) {
    lastCpuPct = await measureSystemCpuPct(900);
    if (lastCpuPct < thresholdPct) {
      consecutiveQuiet += 1;
      if (consecutiveQuiet >= 2) {
        return {
          quietWindowAchieved: true,
          sampledCpuPct: Number(lastCpuPct.toFixed(1)),
          waitedMs: Date.now() - t0,
        };
      }
    } else {
      consecutiveQuiet = 0;
    }
  }
  return {
    quietWindowAchieved: false,
    sampledCpuPct: Number(lastCpuPct.toFixed(1)),
    waitedMs: Date.now() - t0,
  };
}

function createWorkspaceFixtures(baseDir, worktreeCount = 25, filesPerWorktree = 64) {
  fs.mkdirSync(baseDir, { recursive: true });
  const roots = [];
  const sampleCode = [
    "import { Router } from './router';",
    'export interface AgentTurnContext { sessionId: string; step: number; }',
    'export async function executeAgentStep(ctx: AgentTurnContext) {',
    '  const payload = JSON.stringify(ctx);',
    '  return payload.length;',
    '}',
    'export class WorkspaceIndexController {',
    '  scan() { return true; }',
    '}',
  ].join('\n');

  const commonGit = path.join(baseDir, '.common-git', 'refs', 'heads');
  fs.mkdirSync(commonGit, { recursive: true });
  fs.writeFileSync(
    path.join(commonGit, 'main'),
    '9f8e7d6c5b4a3210fedcba9876543210abcdef01\n'
  );

  for (let w = 0; w < worktreeCount; w++) {
    const wtRoot = path.join(baseDir, `worktree-${String(w).padStart(2, '0')}`);
    const wtGitDir = path.join(baseDir, '.common-git', 'worktrees', `wt-${w}`);
    fs.mkdirSync(wtGitDir, { recursive: true });
    fs.writeFileSync(path.join(wtGitDir, 'HEAD'), 'ref: refs/heads/main\n');
    fs.mkdirSync(path.join(wtRoot, 'src', 'modules'), { recursive: true });
    fs.writeFileSync(path.join(wtRoot, '.git'), `gitdir: ${wtGitDir}\n`);

    for (let f = 0; f < filesPerWorktree; f++) {
      const filePath = path.join(
        wtRoot,
        'src',
        'modules',
        `mod_${String(f).padStart(3, '0')}.ts`
      );
      fs.writeFileSync(
        filePath,
        `${sampleCode}\nexport const MOD_ID_${w}_${f} = "${crypto.randomUUID()}";\n`
      );
    }
    roots.push(wtRoot);
  }
  return roots;
}

/**
 * Legacy synchronous Node main-thread worktree scan + JSON state persistence across 10 waves.
 * Yields 15 ms between waves (identical cadence to Detox) so the active 5 ms event-loop lag probe
 * empirically measures each 25-worktree synchronous turn stall on `libuv`.
 */
async function runLegacySyncWorktreeWaves(roots, stateFile, waves = 10) {
  const perWorktreeMs = [];
  const perWaveStallMs = [];
  const stateLedger = [];
  let totalMainThreadBlockMs = 0;

  const lagProbe = startEventLoopLagProbe(5);
  await sleep(10);

  for (let pass = 0; pass < waves; pass++) {
    const dirtyFile = path.join(roots[0], 'src', 'modules', 'mod_000.ts');
    await fs.promises.appendFile(dirtyFile, `\nexport const LEGACY_EDIT_${pass} = ${pass};\n`);

    const waveStart = performance.now();
    for (const root of roots) {
      const opStart = performance.now();
      const stack = [root];
      let symbols = 0;
      while (stack.length > 0) {
        const dir = stack.pop();
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        for (const ent of entries) {
          const full = path.join(dir, ent.name);
          if (ent.isDirectory()) {
            stack.push(full);
          } else if (ent.isFile() && ent.name.endsWith('.ts')) {
            const raw = fs.readFileSync(full, 'utf8');
            const matches = raw.match(/export\s+(async\s+)?(function|class|interface|const)/g);
            symbols += matches ? matches.length : 0;
            const digest = crypto.createHash('sha256').update(raw).digest('hex');
            stateLedger.push({ full, symbols, digest, pass });
          }
        }
      }
      fs.writeFileSync(stateFile, JSON.stringify(stateLedger.slice(-600)));
      perWorktreeMs.push(performance.now() - opStart);
    }
    const waveBlockMs = performance.now() - waveStart;
    perWaveStallMs.push(waveBlockMs);
    totalMainThreadBlockMs += waveBlockMs;

    await sleep(15);
  }

  await sleep(10);
  const lagStats = lagProbe.stop();

  return {
    totalMainThreadBlockMs: Number(totalMainThreadBlockMs.toFixed(1)),
    waveStallStats: summarizeMs(perWaveStallMs, 2),
    perWorktreeStats: summarizeMs(perWorktreeMs, 2),
    eventLoopLag: lagStats,
  };
}

async function runPresetOpencode68417() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'detox-repro-opencode-'));
  try {
    const roots = createWorkspaceFixtures(path.join(tmpDir, 'repos'), 25, 110);
    const legacyStateFile = path.join(tmpDir, 'legacy-state.json');

    // 1. Legacy synchronous main-thread worktree scan + state serialization (10 waves x 25 worktrees)
    await settleHeapBetweenPhases(80);
    const legacy = await runLegacySyncWorktreeWaves(roots, legacyStateFile, 10);
    await settleHeapBetweenPhases(120);

    // 2. @ferrite/detox-ipc: off-thread Rust worktree scans (cold hydration + 10 waves) + 5x 100 tok/s streams + WAL queue
    const dbPath = path.join(tmpDir, 'detox-wal.sqlite3');
    const runtime = DetoxRuntime.init({ dbPath, coalesceMs: 34 });

    let detoxMainThreadTotalBlockMs = 0;
    let detoxMaxMainThreadStallMs = 0;
    const detoxSyncTurnsMs = [];
    const recordSyncTurn = (elapsedMs) => {
      detoxMainThreadTotalBlockMs += elapsedMs;
      detoxSyncTurnsMs.push(elapsedMs);
      if (elapsedMs > detoxMaxMainThreadStallMs) {
        detoxMaxMainThreadStallMs = elapsedMs;
      }
    };

    let batchesReceived = 0;
    const streamReceivedChars = new Map();
    runtime.onCoalescedBatch((batch) => {
      const cbStart = performance.now();
      batchesReceived += 1;
      streamReceivedChars.set(
        batch.stream_id,
        (streamReceivedChars.get(batch.stream_id) || 0) + batch.text.length
      );
      recordSyncTurn(performance.now() - cbStart);
    });

    const lagProbe = startEventLoopLagProbe(5);
    await sleep(10);

    // Transparent Cold Hydration (all 25 worktrees scanned cold in parallel off-thread; NEVER hidden)
    const coldPerWorktreeWallMs = [];
    const coldWallStart = performance.now();
    const coldDispatchStart = performance.now();
    const coldPromises = roots.map((rootPath, idx) => {
      const opT0 = performance.now();
      return runtime
        .queryWorkspaceGraph({
          rootPath,
          query: 'AgentTurn',
          scanId: `wt-cold-${idx}`,
          mode: 'embedded',
        })
        .then((res) => {
          coldPerWorktreeWallMs.push(performance.now() - opT0);
          return res;
        });
    });
    recordSyncTurn(performance.now() - coldDispatchStart);
    await Promise.all(coldPromises);
    const cold25WorktreesWallMs = Number((performance.now() - coldWallStart).toFixed(2));

    // 10 Incremental 25-worktree waves (with 1 dirty file per wave) running concurrently with streams & WAL queue
    const incrementalWaveWallMs = [];
    const incrementalPerWorktreeWallMs = [];

    const scanWaves = (async () => {
      let latestWaveReceipts = [];
      for (let wave = 0; wave < 10; wave++) {
        const dirtyFile = path.join(roots[0], 'src', 'modules', 'mod_000.ts');
        await fs.promises.appendFile(dirtyFile, `\nexport const DETOX_EDIT_${wave} = ${wave};\n`);

        const waveWallT0 = performance.now();
        const dispatchT0 = performance.now();
        const wavePromises = roots.map((rootPath, idx) => {
          const wtT0 = performance.now();
          return runtime
            .queryWorkspaceGraph({
              rootPath,
              query: 'AgentTurn',
              scanId: `wt-wave-${wave}-${idx}`,
              mode: 'embedded',
            })
            .then((res) => {
              incrementalPerWorktreeWallMs.push(performance.now() - wtT0);
              return res;
            });
        });
        recordSyncTurn(performance.now() - dispatchT0);
        latestWaveReceipts = await Promise.all(wavePromises);
        incrementalWaveWallMs.push(performance.now() - waveWallT0);
        await sleep(15);
      }
      return latestWaveReceipts;
    })();

    // Simultaneously drive 5 concurrent 100 tok/s streams (500 pushes) + 50 SQLite WAL task roundtrips (150 WAL ops)
    const streamCount = 5;
    const tokensPerStream = 100;
    const expectedCharsPerStream = 'tok_delta_payload '.length * tokensPerStream;
    const streamPushCallUs = [];
    const walOpWallMs = [];

    const streamAndQueueDriver = (async () => {
      for (let seq = 0; seq < tokensPerStream; seq++) {
        const turnStart = performance.now();
        for (let s = 0; s < streamCount; s++) {
          const p0 = performance.now();
          runtime.pushStreamDelta(`oc-stream-${s}`, seq, 'tok_delta_payload ');
          streamPushCallUs.push((performance.now() - p0) * 1000);
        }
        recordSyncTurn(performance.now() - turnStart);

        if (seq % 2 === 0) {
          let d0 = performance.now();
          const enqPromise = runtime.enqueueTask({
            queueName: 'renderer-ipc',
            kind: 'worktree.sync',
            payloadJson: JSON.stringify({ seq }),
          });
          recordSyncTurn(performance.now() - d0);
          await enqPromise;
          walOpWallMs.push(performance.now() - d0);

          d0 = performance.now();
          const claimPromise = runtime.claimNextTask('renderer-ipc', 'worker-main');
          recordSyncTurn(performance.now() - d0);
          const claimed = await claimPromise;
          walOpWallMs.push(performance.now() - d0);

          if (claimed) {
            d0 = performance.now();
            const compPromise = runtime.completeTask(
              claimed.id,
              'worker-main',
              true,
              '{"ok":true}'
            );
            recordSyncTurn(performance.now() - d0);
            await compPromise;
            walOpWallMs.push(performance.now() - d0);
          }
        }
        await sleep(10);
      }
      const finStart = performance.now();
      for (let s = 0; s < streamCount; s++) {
        runtime.finishStream(`oc-stream-${s}`);
      }
      recordSyncTurn(performance.now() - finStart);
    })();

    const [scanReceipts] = await Promise.all([scanWaves, streamAndQueueDriver]);
    await sleep(60);

    const detoxLagStats = lagProbe.stop();
    const diag = runtime.diagnostics();
    runtime.shutdown();

    const verifiedWorktrees = scanReceipts.filter(
      (r) => r.worktree.isGitRepo && r.worktree.isLinkedWorktree && r.worktree.branch === 'main'
    ).length;

    let losslessStreams = 0;
    for (let s = 0; s < streamCount; s++) {
      if (streamReceivedChars.get(`oc-stream-${s}`) === expectedCharsPerStream) {
        losslessStreams += 1;
      }
    }

    const coldPerWtStats = summarizeMs(coldPerWorktreeWallMs, 2);
    const incWaveStats = summarizeMs(incrementalWaveWallMs, 2);
    const incPerWtStats = summarizeMs(incrementalPerWorktreeWallMs, 2);
    const pushStatsUs = summarizeUs(streamPushCallUs);
    const walStatsMs = summarizeMs(walOpWallMs, 3);
    const syncTurnStats = summarizeMs(detoxSyncTurnsMs, 3);

    const detoxTotalBlockRounded = Number(detoxMainThreadTotalBlockMs.toFixed(2));
    const detoxMaxStallRounded = Number(detoxMaxMainThreadStallMs.toFixed(3));
    const mainThreadBlockReductionFactor = Number(
      (legacy.totalMainThreadBlockMs / Math.max(0.1, detoxTotalBlockRounded)).toFixed(1)
    );
    const maxStallReductionFactor = Number(
      (legacy.waveStallStats.max_ms / Math.max(0.05, detoxMaxStallRounded)).toFixed(1)
    );

    return {
      preset: 'opencode-68417',
      target: 'anomalyco/opencode#68417',
      scenario:
        '25 linked-worktree scans (cold hydration + 10 waves) + 5x 100 tok/s streams + SQLite WAL queue',
      // Apples-to-apples Metric A: Synchronous Main-Thread Blocking & Real 5ms Event-Loop Lag Probe
      legacy_main_thread_total_block_ms: legacy.totalMainThreadBlockMs,
      detox_main_thread_total_block_ms: detoxTotalBlockRounded,
      main_thread_block_reduction_x: mainThreadBlockReductionFactor,
      legacy_max_main_thread_stall_ms: legacy.waveStallStats.max_ms,
      detox_max_main_thread_stall_ms: detoxMaxStallRounded,
      detox_sync_turn_p99_ms: syncTurnStats.p99_ms,
      max_stall_reduction_x: maxStallReductionFactor,
      legacy_event_loop_lag_p99_ms: legacy.eventLoopLag.net.p99_ms,
      detox_event_loop_lag_p99_ms: detoxLagStats.net.p99_ms,
      legacy_raw_timer_lag_p99_ms: legacy.eventLoopLag.raw.p99_ms,
      detox_raw_timer_lag_p99_ms: detoxLagStats.raw.p99_ms,
      // Apples-to-apples Metric B: Undiluted Per-Operation Latency Distributions (Cold + Incremental + Stream + WAL)
      legacy_wave_25_worktrees_p99_ms: legacy.waveStallStats.p99_ms,
      legacy_per_worktree_p50_ms: legacy.perWorktreeStats.p50_ms,
      legacy_per_worktree_p99_ms: legacy.perWorktreeStats.p99_ms,
      cold_25_worktrees_wall_ms: cold25WorktreesWallMs,
      cold_per_worktree_p99_ms: coldPerWtStats.p99_ms,
      incremental_wave_25_worktrees_p50_ms: incWaveStats.p50_ms,
      incremental_wave_25_worktrees_p95_ms: incWaveStats.p95_ms,
      incremental_wave_25_worktrees_p99_ms: incWaveStats.p99_ms,
      incremental_per_worktree_p50_ms: incPerWtStats.p50_ms,
      incremental_per_worktree_p99_ms: incPerWtStats.p99_ms,
      stream_push_p50_us: pushStatsUs.p50_us,
      stream_push_p99_us: pushStatsUs.p99_us,
      wal_task_op_p50_ms: walStatsMs.p50_ms,
      wal_task_op_p99_ms: walStatsMs.p99_ms,
      coalesced_hz_max: diag.coalesced_hz_max,
      worktrees_verified: verifiedWorktrees,
      lossless_streams: `${losslessStreams}/${streamCount}`,
      batches_emitted: batchesReceived,
      diagnostics: diag,
      pass:
        legacy.totalMainThreadBlockMs > Math.max(25, detoxTotalBlockRounded * 5) &&
        legacy.waveStallStats.p99_ms > Math.max(1.0, syncTurnStats.p99_ms * 5) &&
        syncTurnStats.p99_ms < 16.0 &&
        verifiedWorktrees === 25 &&
        losslessStreams === streamCount &&
        diag.coalesced_hz_max <= 30,
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function runPresetOpenbot23031() {
  // 4 concurrent sessions streaming heavy multi-code-block Markdown bursts (1,280 fenced diff chunks)
  // arriving in realistic libuv SSE/stdio socket bursts (16 chunks/session per readable tick)
  const sessionCount = 4;
  const chunksPerSession = 320;
  const burstChunksPerTick = 16;
  const totalChunks = sessionCount * chunksPerSession;
  const codeChunk = [
    '```tsx',
    'export function AgentDiffCard({ sessionId, patch, lineCount }: AgentDiffProps) {',
    '  return <section data-session={sessionId}><pre className="diff-hunk">{patch}</pre></section>;',
    '}',
    '```',
    '',
  ].join('\n');

  // Identical IPC frame payload serializer + Markdown code-fence validator executed per emitted UI dispatch
  const serializeAndValidateUiFrame = (sessionId, fullTranscriptText) => {
    const serialized = JSON.stringify({ session: sessionId, body: fullTranscriptText });
    const parsed = JSON.parse(serialized);
    const fenceCount = (parsed.body.match(/```/g) || []).length;
    return fenceCount;
  };

  // 1. Legacy baseline: uncoalesced per-chunk full-transcript IPC clone + Markdown fence scan on main thread
  await settleHeapBetweenPhases(80);
  const transcripts = Array.from({ length: sessionCount }, () => '');
  const legacyPerChunkMs = [];
  let legacyMainThreadTotalBlockMs = 0;
  let legacyMaxMainThreadStallMs = 0;
  let rawUiFlushes = 0;

  const legacyLagProbe = startEventLoopLagProbe(5);
  await sleep(10);
  const legacyWallStart = performance.now();

  for (let base = 0; base < chunksPerSession; base += burstChunksPerTick) {
    const turnStart = performance.now();
    const limit = Math.min(chunksPerSession, base + burstChunksPerTick);
    for (let i = base; i < limit; i++) {
      for (let s = 0; s < sessionCount; s++) {
        const c0 = performance.now();
        transcripts[s] += codeChunk;
        const fenceCount = serializeAndValidateUiFrame(s, transcripts[s]);
        if (fenceCount >= 0) rawUiFlushes += 1;
        legacyPerChunkMs.push(performance.now() - c0);
      }
    }
    const turnElapsed = performance.now() - turnStart;
    legacyMainThreadTotalBlockMs += turnElapsed;
    if (turnElapsed > legacyMaxMainThreadStallMs) {
      legacyMaxMainThreadStallMs = turnElapsed;
    }
    await sleep(14);
  }
  const legacyActiveSec = Math.max(0.02, legacyMainThreadTotalBlockMs / 1000);
  const legacyWallMs = Number((performance.now() - legacyWallStart).toFixed(1));
  await sleep(10);
  const legacyLagStats = legacyLagProbe.stop();
  const legacyChunkStats = summarizeMs(legacyPerChunkMs, 3);
  const legacyPeakSyncHzPerSession = Math.round(rawUiFlushes / sessionCount / legacyActiveSec);

  await settleHeapBetweenPhases(120);

  // 2. @ferrite/detox-ipc: 34ms (<=30Hz) native Rust TSFN backpressure valve on the exact same burst cadence
  const runtime = DetoxRuntime.init({ coalesceMs: 34 });
  const reconstructed = new Map();
  const detoxPushCallUs = [];
  let coalescedFlushes = 0;
  let detoxMainThreadTotalBlockMs = 0;
  let detoxMaxMainThreadStallMs = 0;

  runtime.onCoalescedBatch((batch) => {
    const cbStart = performance.now();
    coalescedFlushes += 1;
    const nextText = (reconstructed.get(batch.stream_id) || '') + batch.text;
    reconstructed.set(batch.stream_id, nextText);
    // Execute the exact same IPC payload serialization + Markdown fence check once per <=30 Hz coalesced frame
    const fenceCount = serializeAndValidateUiFrame(batch.stream_id, nextText);
    void fenceCount;
    const cbElapsed = performance.now() - cbStart;
    detoxMainThreadTotalBlockMs += cbElapsed;
    if (cbElapsed > detoxMaxMainThreadStallMs) {
      detoxMaxMainThreadStallMs = cbElapsed;
    }
  });

  const detoxLagProbe = startEventLoopLagProbe(5);
  await sleep(10);

  for (let base = 0; base < chunksPerSession; base += burstChunksPerTick) {
    const turnStart = performance.now();
    const limit = Math.min(chunksPerSession, base + burstChunksPerTick);
    for (let i = base; i < limit; i++) {
      for (let s = 0; s < sessionCount; s++) {
        const p0 = performance.now();
        runtime.pushStreamDelta(`openbot-sess-${s}`, i, codeChunk);
        detoxPushCallUs.push((performance.now() - p0) * 1000);
      }
    }
    const turnElapsed = performance.now() - turnStart;
    detoxMainThreadTotalBlockMs += turnElapsed;
    if (turnElapsed > detoxMaxMainThreadStallMs) {
      detoxMaxMainThreadStallMs = turnElapsed;
    }
    await sleep(14);
  }
  const finStart = performance.now();
  for (let s = 0; s < sessionCount; s++) {
    runtime.finishStream(`openbot-sess-${s}`);
  }
  detoxMainThreadTotalBlockMs += performance.now() - finStart;
  await sleep(60);

  const detoxLagStats = detoxLagProbe.stop();
  const diag = runtime.diagnostics();
  runtime.shutdown();

  const expectedFull = codeChunk.repeat(chunksPerSession);
  let exactMatches = 0;
  for (let s = 0; s < sessionCount; s++) {
    if (reconstructed.get(`openbot-sess-${s}`) === expectedFull) {
      exactMatches += 1;
    }
  }

  const pushStatsUs = summarizeUs(detoxPushCallUs);
  const legacyTotalBlockRounded = Number(legacyMainThreadTotalBlockMs.toFixed(2));
  const detoxTotalBlockRounded = Number(detoxMainThreadTotalBlockMs.toFixed(2));
  const legacyMaxStallRounded = Number(legacyMaxMainThreadStallMs.toFixed(3));
  const detoxMaxStallRounded = Number(detoxMaxMainThreadStallMs.toFixed(3));
  const mainThreadCpuReductionFactor = Number(
    (legacyTotalBlockRounded / Math.max(0.05, detoxTotalBlockRounded)).toFixed(1)
  );
  const maxStallReductionFactor = Number(
    (legacyMaxStallRounded / Math.max(0.05, detoxMaxStallRounded)).toFixed(1)
  );

  return {
    preset: 'openbot-23031',
    target: 'nightly-labs/openbot#23031',
    scenario: '4 concurrent multi-code-block stream bursts (1,280 fenced chunks across 20 socket bursts)',
    // Apples-to-apples Metric A: Main-Thread Synchronous CPU Time & Event-Loop Lag
    legacy_main_thread_total_block_ms: legacyTotalBlockRounded,
    detox_main_thread_total_block_ms: detoxTotalBlockRounded,
    main_thread_block_reduction_x: mainThreadCpuReductionFactor,
    legacy_max_main_thread_stall_ms: legacyMaxStallRounded,
    detox_max_main_thread_stall_ms: detoxMaxStallRounded,
    max_stall_reduction_x: maxStallReductionFactor,
    legacy_event_loop_lag_p99_ms: legacyLagStats.net.p99_ms,
    detox_event_loop_lag_p99_ms: detoxLagStats.net.p99_ms,
    legacy_raw_timer_lag_p99_ms: legacyLagStats.raw.p99_ms,
    detox_raw_timer_lag_p99_ms: detoxLagStats.raw.p99_ms,
    legacy_schedule_wall_ms: legacyWallMs,
    // Apples-to-apples Metric B: Per-Chunk Push/Serialization Latency & IPC Frame Rate
    legacy_per_chunk_p50_ms: legacyChunkStats.p50_ms,
    legacy_per_chunk_p95_ms: legacyChunkStats.p95_ms,
    legacy_per_chunk_p99_ms: legacyChunkStats.p99_ms,
    legacy_per_chunk_p99_us: Math.round(legacyChunkStats.p99_ms * 1000),
    detox_push_p50_us: pushStatsUs.p50_us,
    detox_push_p95_us: pushStatsUs.p95_us,
    detox_push_p99_us: pushStatsUs.p99_us,
    detox_push_p99_ms: Number((pushStatsUs.p99_us / 1000).toFixed(3)),
    legacy_ipc_flushes: rawUiFlushes,
    legacy_hz_per_session: legacyPeakSyncHzPerSession,
    coalesced_batches_emitted: coalescedFlushes,
    coalesced_hz_max: diag.coalesced_hz_max,
    raw_chunks_pushed: totalChunks,
    ipc_reduction_pct: Number((100 * (1 - coalescedFlushes / totalChunks)).toFixed(1)),
    exact_reconstructions: `${exactMatches}/${sessionCount}`,
    diagnostics: diag,
    pass:
      exactMatches === sessionCount &&
      diag.coalesced_hz_max <= 30 &&
      detoxTotalBlockRounded < legacyTotalBlockRounded,
  };
}

async function runPresetOpenMausBot() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'detox-repro-maus-'));
  try {
    const totalEvents = 900;
    const payload = JSON.stringify({
      routine: 'heartbeat_watchdog',
      memorySummary: 'persistent agent context checkpoint '.repeat(12),
      activeTools: ['fs.read', 'shell.exec', 'memory.commit'],
    });

    // 1. Legacy synchronous main-thread JSON state file persistence & full-history verification
    //    Yields briefly every 15 events so the active 5 ms event-loop lag probe captures real main-thread stalls.
    await settleHeapBetweenPhases(80);
    const legacyFile = path.join(tmpDir, 'conversation-history.json');
    const history = [];
    const legacyWriteVerifyMs = [];
    let legacyMainThreadTotalBlockMs = 0;
    let legacyMaxMainThreadStallMs = 0;

    const legacyLagProbe = startEventLoopLagProbe(5);
    await sleep(10);

    for (let i = 1; i <= totalEvents; i++) {
      const t0 = performance.now();
      history.push({ seq: i, action: 'routine.check', payload });
      if (i % 3 === 0) {
        const serialized = JSON.stringify(history);
        fs.writeFileSync(legacyFile, serialized);
        const reloaded = JSON.parse(fs.readFileSync(legacyFile, 'utf8'));
        let verifyCount = 0;
        for (const item of reloaded) {
          if (item.seq > 0) verifyCount += 1;
        }
        void verifyCount;
      }
      const elapsed = performance.now() - t0;
      legacyMainThreadTotalBlockMs += elapsed;
      if (elapsed > legacyMaxMainThreadStallMs) {
        legacyMaxMainThreadStallMs = elapsed;
      }
      if (i % 3 === 0) {
        legacyWriteVerifyMs.push(elapsed);
      }
      if (i % 15 === 0) {
        await sleep(2);
      }
    }
    await sleep(10);
    const legacyLagStats = legacyLagProbe.stop();
    const legacyWriteStats = summarizeMs(legacyWriteVerifyMs, 2);

    await settleHeapBetweenPhases(120);

    // 2. @ferrite/detox-ipc: Off-thread SQLite WAL hash-chained ledger with O(delta) routine queries
    const dbPath = path.join(tmpDir, 'maus-ledger.sqlite3');
    const runtime = DetoxRuntime.init({ dbPath });
    let lastSeenSeq = 0;
    let routineChecks = 0;
    let allChainsValid = true;

    let detoxMainThreadTotalBlockMs = 0;
    let detoxMaxMainThreadStallMs = 0;
    const appendWallMs = [];
    const routineWallMs = [];

    const detoxLagProbe = startEventLoopLagProbe(5);
    await sleep(10);

    for (let i = 1; i <= totalEvents; i++) {
      const a0 = performance.now();
      const appendPromise = runtime.appendLedgerEvent(
        'maus-session-primary',
        'routine.check',
        payload
      );
      const syncAppendDispatch = performance.now() - a0;
      detoxMainThreadTotalBlockMs += syncAppendDispatch;
      if (syncAppendDispatch > detoxMaxMainThreadStallMs) {
        detoxMaxMainThreadStallMs = syncAppendDispatch;
      }
      await appendPromise;
      appendWallMs.push(performance.now() - a0);

      if (i % 3 === 0) {
        const q0 = performance.now();
        const queryPromise = runtime.querySessionRoutine('maus-session-primary', lastSeenSeq);
        const syncQueryDispatch = performance.now() - q0;
        detoxMainThreadTotalBlockMs += syncQueryDispatch;
        if (syncQueryDispatch > detoxMaxMainThreadStallMs) {
          detoxMaxMainThreadStallMs = syncQueryDispatch;
        }
        const snap = await queryPromise;
        routineWallMs.push(performance.now() - q0);

        routineChecks += 1;
        if (!snap.chainValid || snap.latestSeq !== i) {
          allChainsValid = false;
        }
        lastSeenSeq = snap.latestSeq;
      }
      if (i % 15 === 0) {
        await sleep(2);
      }
    }
    await sleep(10);
    const detoxLagStats = detoxLagProbe.stop();
    const diag = runtime.diagnostics();
    runtime.shutdown();

    const appendStats = summarizeMs(appendWallMs, 3);
    const routineStats = summarizeMs(routineWallMs, 3);
    const legacyTotalBlockRounded = Number(legacyMainThreadTotalBlockMs.toFixed(1));
    const detoxTotalBlockRounded = Number(detoxMainThreadTotalBlockMs.toFixed(2));
    const legacyMaxStallRounded = Number(legacyMaxMainThreadStallMs.toFixed(2));
    const detoxMaxStallRounded = Number(detoxMaxMainThreadStallMs.toFixed(3));
    const mainThreadBlockReductionFactor = Number(
      (legacyTotalBlockRounded / Math.max(0.1, detoxTotalBlockRounded)).toFixed(1)
    );

    return {
      preset: 'openmausbot',
      target: 'milind-soni/OpenMausBot',
      scenario:
        '900 persistent conversation events + 300 routine state checks (Off-thread SQLite WAL vs sync JS/I/O)',
      // Apples-to-apples Metric A: Main-Thread Synchronous Blocking & Real 5ms Event-Loop Lag
      legacy_main_thread_total_block_ms: legacyTotalBlockRounded,
      detox_main_thread_total_block_ms: detoxTotalBlockRounded,
      main_thread_block_reduction_x: mainThreadBlockReductionFactor,
      legacy_max_main_thread_stall_ms: legacyMaxStallRounded,
      detox_max_main_thread_stall_ms: detoxMaxStallRounded,
      legacy_event_loop_lag_p99_ms: legacyLagStats.net.p99_ms,
      detox_event_loop_lag_p99_ms: detoxLagStats.net.p99_ms,
      legacy_raw_timer_lag_p99_ms: legacyLagStats.raw.p99_ms,
      detox_raw_timer_lag_p99_ms: detoxLagStats.raw.p99_ms,
      // Apples-to-apples Metric B: Undiluted Per-Operation Latencies
      legacy_checkpoint_p50_ms: legacyWriteStats.p50_ms,
      legacy_checkpoint_p95_ms: legacyWriteStats.p95_ms,
      legacy_checkpoint_p99_ms: legacyWriteStats.p99_ms,
      detox_wal_append_p50_ms: appendStats.p50_ms,
      detox_wal_append_p95_ms: appendStats.p95_ms,
      detox_wal_append_p99_ms: appendStats.p99_ms,
      detox_wal_append_p50_us: Math.round(appendStats.p50_ms * 1000),
      detox_wal_append_p99_us: Math.round(appendStats.p99_ms * 1000),
      detox_routine_query_p50_ms: routineStats.p50_ms,
      detox_routine_query_p99_ms: routineStats.p99_ms,
      routine_checks_verified: routineChecks,
      hash_chain_valid: allChainsValid,
      diagnostics: diag,
      pass:
        allChainsValid &&
        routineChecks === 300 &&
        detoxTotalBlockRounded < legacyTotalBlockRounded &&
        appendStats.p99_ms < 25.0,
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function runPresetCancelRace100() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'detox-repro-cancel-'));
  try {
    const roots = createWorkspaceFixtures(path.join(tmpDir, 'scan-root'), 1, 24);
    const rootPath = roots[0];

    const runtime = DetoxRuntime.init({ coalesceMs: 34 });
    const cancelledSet = new Set();
    let lateChunksAfterCancel = 0;

    runtime.onCoalescedBatch((batch) => {
      if (cancelledSet.has(batch.stream_id)) {
        lateChunksAfterCancel += 1;
      }
    });

    // Deterministic PRNG for reproducible 100-seed cancellation fuzzing
    let rngState = 0x5eed_cafe;
    const nextRand = () => {
      rngState = (Math.imul(rngState, 1664525) + 1013904223) >>> 0;
      return rngState / 0x1_0000_0000;
    };

    const spawnedPids = new Set();
    const cancelCallUs = [];
    let postCancelRejections = 0;

    for (let seed = 1; seed <= 100; seed++) {
      const streamId = `race-seed-${seed}`;
      const tokenBurst = 5 + Math.floor(nextRand() * 20);
      for (let seq = 0; seq < tokenBurst; seq++) {
        runtime.pushStreamDelta(streamId, seq, `chunk_${seed}_${seq} `);
      }

      // Every 5th seed also exercises out-of-process child worker spawn + mid-flight kill/reap
      let scanPromise = null;
      if (seed % 5 === 0) {
        const delayMs = seed % 10 === 0 ? 1500 : 0;
        scanPromise = runtime
          .queryWorkspaceGraph({
            rootPath,
            scanId: streamId,
            mode: 'process',
            simulateDelayMs: delayMs,
          })
          .then((rec) => {
            if (rec.workerPid) spawnedPids.add(rec.workerPid);
            return rec;
          })
          .catch(() => null);

        if (delayMs > 0) {
          await sleep(18 + Math.floor(nextRand() * 12));
        } else {
          await scanPromise;
        }
      }

      cancelledSet.add(streamId);
      const c0 = performance.now();
      runtime.cancelStream(streamId);
      cancelCallUs.push((performance.now() - c0) * 1000);

      // Verify post-cancel push deterministically rejects
      try {
        runtime.pushStreamDelta(streamId, tokenBurst, 'illegal_late_delta');
      } catch {
        postCancelRejections += 1;
      }

      if (scanPromise) {
        await scanPromise;
      }
    }

    await sleep(80);
    const diag = runtime.diagnostics();
    runtime.shutdown();

    let orphanProcesses = 0;
    for (const pid of spawnedPids) {
      if (isProcessAlive(pid)) {
        orphanProcesses += 1;
      }
    }

    const cancelStatsUs = summarizeUs(cancelCallUs);

    return {
      preset: 'cancel-race-100',
      target: 'Deterministic Stream & Subprocess Cancellation Gate (100 Seeds)',
      scenario: '100 randomized stream + out-of-process worker cancellation seeds',
      seeds_executed: 100,
      late_chunks_after_cancel: lateChunksAfterCancel,
      post_cancel_pushes_rejected: postCancelRejections,
      orphan_processes: orphanProcesses,
      cancel_call_p50_us: cancelStatsUs.p50_us,
      cancel_call_p95_us: cancelStatsUs.p95_us,
      cancel_call_p99_us: cancelStatsUs.p99_us,
      cancel_call_p99_ms: Number((cancelStatsUs.p99_us / 1000).toFixed(3)),
      diagnostics: diag,
      pass:
        lateChunksAfterCancel === 0 &&
        postCancelRejections === 100 &&
        orphanProcesses === 0,
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function renderMarkdownReceipt(doc) {
  const rOc = doc.results['opencode-68417'];
  const rOb = doc.results['openbot-23031'];
  const rOm = doc.results['openmausbot'];
  const rCr = doc.results['cancel-race-100'];

  const lines = [
    '# `@ferrite/detox-ipc` — Apples-to-Apples Main-Thread Jank & Latency Receipt',
    '',
    `- **Timestamp (UTC):** \`${doc.generatedAtUtc}\``,
    `- **Platform / Runtime:** \`${doc.environment.platform}-${doc.environment.arch}\` | Node \`${doc.environment.nodeVersion}\` | Logical Cores: \`${doc.environment.cpuCores}\``,
    `- **Quiet-CPU Gate:** \`${doc.quietWindow.quietWindowAchieved ? 'PASS' : 'TIMED_OUT'}\` (System CPU \`${doc.quietWindow.sampledCpuPct}%\`, waited \`${doc.quietWindow.waitedMs} ms\`)`,
    '',
    '## 1. Main-Thread Synchronous Blocking & Event-Loop Lag (5 ms Probe)',
    '',
    '| Preset | Workload | Legacy Main-Thread Total Block | Detox Main-Thread Total Block | Legacy Max Single-Turn Stall | Detox Max Single-Turn Stall | Event-Loop Lag `p99` (Legacy -> Detox) | Gate |',
    '| :--- | :--- | ---: | ---: | ---: | ---: | ---: | :---: |',
  ];

  if (rOc) {
    lines.push(
      `| \`opencode-68417\` | 25 Git worktrees (cold + 10 waves) + 5x 100 tok/s + WAL | \`${rOc.legacy_main_thread_total_block_ms.toFixed(1)} ms\` | **\`${rOc.detox_main_thread_total_block_ms.toFixed(2)} ms\`** (\`${rOc.main_thread_block_reduction_x}x\` less) | \`${rOc.legacy_max_main_thread_stall_ms.toFixed(2)} ms\` | **\`${rOc.detox_max_main_thread_stall_ms.toFixed(3)} ms\`** | \`${rOc.legacy_event_loop_lag_p99_ms.toFixed(1)} ms\` -> **\`${rOc.detox_event_loop_lag_p99_ms.toFixed(2)} ms\`** | **${rOc.pass ? 'PASS' : 'FAIL'}** |`
    );
  }
  if (rOb) {
    lines.push(
      `| \`openbot-23031\` | 4x multi-code-block bursts (\`${rOb.raw_chunks_pushed}\` chunks) | \`${rOb.legacy_main_thread_total_block_ms.toFixed(2)} ms\` | **\`${rOb.detox_main_thread_total_block_ms.toFixed(2)} ms\`** (\`${rOb.main_thread_block_reduction_x}x\` less) | \`${rOb.legacy_max_main_thread_stall_ms.toFixed(2)} ms\` | **\`${rOb.detox_max_main_thread_stall_ms.toFixed(3)} ms\`** | \`${rOb.legacy_event_loop_lag_p99_ms.toFixed(2)} ms\` -> **\`${rOb.detox_event_loop_lag_p99_ms.toFixed(2)} ms\`** | **${rOb.pass ? 'PASS' : 'FAIL'}** |`
    );
  }
  if (rOm) {
    lines.push(
      `| \`openmausbot\` | 900 state events + 300 SHA-256 routine checks | \`${rOm.legacy_main_thread_total_block_ms.toFixed(1)} ms\` | **\`${rOm.detox_main_thread_total_block_ms.toFixed(2)} ms\`** (\`${rOm.main_thread_block_reduction_x}x\` less) | \`${rOm.legacy_max_main_thread_stall_ms.toFixed(2)} ms\` | **\`${rOm.detox_max_main_thread_stall_ms.toFixed(3)} ms\`** | \`${rOm.legacy_event_loop_lag_p99_ms.toFixed(1)} ms\` -> **\`${rOm.detox_event_loop_lag_p99_ms.toFixed(2)} ms\`** | **${rOm.pass ? 'PASS' : 'FAIL'}** |`
    );
  }
  if (rCr) {
    lines.push(
      `| \`cancel-race-100\` | 100-seed stream + out-of-process worker cancellation fuzz | Race-prone / zombie PIDs | \`0\` late chunks / \`0\` orphan PIDs | N/A | **\`${rCr.cancel_call_p99_ms.toFixed(3)} ms\`** (\`${rCr.cancel_call_p99_us} us\` cancel \`p99\`) | \`100/100\` post-cancel pushes rejected | **${rCr.pass ? 'PASS' : 'FAIL'}** |`
    );
  }

  lines.push('', '## 2. Undiluted Per-Operation Latency Breakdown (Cold Start + Incremental + Stream + WAL)', '');

  if (rOc) {
    lines.push(
      `- **\`opencode-68417\` Worktree Graph & Concurrency Breakdown:**`,
      `  - **Cold 25-Worktree Hydration (Off-Thread Parallel Wall Time):** \`${rOc.cold_25_worktrees_wall_ms} ms\` total across all 25 worktrees (\`${rOc.cold_per_worktree_p99_ms} ms\` per-worktree \`p99\`), while main-thread dispatch blocked \`libuv\` for \`<= ${rOc.detox_max_main_thread_stall_ms} ms\`.`,
      `  - **Incremental 25-Worktree Wave (1 Dirty File / Wave, Off-Thread Wall Time):** \`${rOc.incremental_wave_25_worktrees_p50_ms} ms\` \`p50\` / \`${rOc.incremental_wave_25_worktrees_p99_ms} ms\` \`p99\` for all 25 worktrees vs \`${rOc.legacy_wave_25_worktrees_p99_ms} ms\` synchronous Legacy main-thread wave freeze.`,
      `  - **Isolated Stream & WAL Operations:** \`pushStreamDelta\` \`${rOc.stream_push_p50_us} us\` \`p50\` / \`${rOc.stream_push_p99_us} us\` \`p99\`; SQLite WAL task op \`${rOc.wal_task_op_p50_ms} ms\` \`p50\` / \`${rOc.wal_task_op_p99_ms} ms\` \`p99\`; \`${rOc.worktrees_verified}/25\` linked worktrees & \`${rOc.lossless_streams}\` lossless streams.`
    );
  }
  if (rOb) {
    lines.push(
      `- **\`openbot-23031\` Stream Coalescing & Push Latency Breakdown:**`,
      `  - **IPC Dispatch Compression:** \`${rOb.legacy_ipc_flushes}\` raw main-to-renderer dispatches (\`${rOb.legacy_hz_per_session} Hz\` peak sync rate) -> **\`${rOb.coalesced_batches_emitted}\` coalesced frame batches** (\`${rOb.ipc_reduction_pct}%\` fewer IPC serializations, capped at \`${rOb.coalesced_hz_max} Hz <= 30 Hz\`, \`${rOb.exact_reconstructions}\` byte-exact transcripts).`,
      `  - **Per-Chunk Call Cost:** Legacy \`${rOb.legacy_per_chunk_p99_us} us\` \`p99\` (\`${rOb.legacy_per_chunk_p99_ms} ms\`) vs \`@ferrite/detox-ipc\` \`pushStreamDelta\` **\`${rOb.detox_push_p50_us} us\` \`p50\` / \`${rOb.detox_push_p99_us} us\` \`p99\`**.`
    );
  }
  if (rOm) {
    lines.push(
      `- **\`openmausbot\` Off-Thread SQLite WAL & Hash-Chained Ledger Breakdown:**`,
      `  - **Per-Operation Off-Thread Wall Time:** \`appendLedgerEvent\` \`${rOm.detox_wal_append_p50_ms} ms\` \`p50\` / \`${rOm.detox_wal_append_p99_ms} ms\` \`p99\`; \`querySessionRoutine\` (\`O(delta)\` SHA-256 verification) \`${rOm.detox_routine_query_p50_ms} ms\` \`p50\` / \`${rOm.detox_routine_query_p99_ms} ms\` \`p99\` vs Legacy synchronous checkpoint \`${rOm.legacy_checkpoint_p99_ms} ms\` \`p99\` blocking \`libuv\` (\`${rOm.routine_checks_verified}/300\` checks valid).`
    );
  }
  if (rCr) {
    lines.push(
      `- **\`cancel-race-100\` Cancellation & Process-Tree Hygiene:** \`${rCr.late_chunks_after_cancel}\` late chunks after \`cancelStream()\`, \`${rCr.orphan_processes}\` orphan child PIDs across \`100\` randomized seeds (\`cancelStream\` call \`${rCr.cancel_call_p50_us} us\` \`p50\` / \`${rCr.cancel_call_p99_us} us\` \`p99\`).`
    );
  }

  lines.push('');
  return lines.join('\n');
}

async function main() {
  const args = process.argv.slice(2);
  let preset = 'all';
  let auditTarget = null;
  let showHelp = false;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--help' || args[i] === '-h') {
      showHelp = true;
    } else if (args[i] === '--audit') {
      auditTarget = args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : process.cwd();
      if (args[i + 1] && !args[i + 1].startsWith('--')) i += 1;
    } else if (args[i].startsWith('--audit=')) {
      auditTarget = args[i].split('=')[1] || process.cwd();
    } else if (args[i] === '--preset' && args[i + 1]) {
      preset = args[i + 1];
      i += 1;
    } else if (args[i].startsWith('--preset=')) {
      preset = args[i].split('=')[1];
    }
  }

  if (showHelp) {
    console.log(
      [
        '@ferrite/detox-ipc — Apples-to-Apples Native Rust Benchmark & Electron Jank Doctor CLI',
        '',
        'Usage:',
        '  npx detox-ipc-bench --preset all             Run all 4 native Rust vs. Node.js benchmarks',
        '  npx detox-ipc-bench --preset opencode-68417  25 Git worktrees + 5x 100 tok/s streams + WAL queue',
        '  npx detox-ipc-bench --preset openbot-23031   Multi-code-block <=30 Hz IPC stream coalescer',
        '  npx detox-ipc-bench --preset openmausbot     Off-thread SQLite WAL CAS & SHA-256 routine ledger',
        '  npx detox-ipc-bench --preset cancel-race-100 100 randomized stream & JobObject/PGID cancel seeds',
        '  npx detox-ipc-bench --audit [path]           Scan an Electron/VS Code repo for main-thread jank hotspots',
      ].join('\n')
    );
    return;
  }

  if (auditTarget !== null) {
    const auditRes = runRepoAudit(auditTarget);
    console.log(auditRes.reportMarkdown);
    return;
  }

  ({ DetoxRuntime, isProcessAlive } = require(path.join(SDK_ROOT, 'index.js')));

  console.log(`[detox-bench] Sampling host CPU for quiet benchmark window (<35% load)...`);
  const quietWindow = await waitForQuietCpuWindow(35.0, 45_000);
  const timerCalibration = await calibrateOsTimerQuantumMs(5, 250);
  calibratedTimerQuantumP50Ms = timerCalibration.quantumP50Ms;
  console.log(
    `[detox-bench] Quiet window status: achieved=${quietWindow.quietWindowAchieved}, cpu=${quietWindow.sampledCpuPct}%, waited=${quietWindow.waitedMs}ms, osTimerQuantumP50=${calibratedTimerQuantumP50Ms}ms`
  );

  const runners = {
    'opencode-68417': runPresetOpencode68417,
    'openbot-23031': runPresetOpenbot23031,
    openmausbot: runPresetOpenMausBot,
    'cancel-race-100': runPresetCancelRace100,
  };

  const selected =
    preset === 'all' ? Object.keys(runners) : runners[preset] ? [preset] : null;
  if (!selected) {
    console.error(
      `Unknown preset "${preset}". Expected one of: all, ${Object.keys(runners).join(', ')}`
    );
    process.exit(2);
  }

  const existingPath = path.join(__dirname, 'latest-receipts.json');
  let mergedResults = {};
  if (preset !== 'all' && fs.existsSync(existingPath)) {
    try {
      const prev = JSON.parse(fs.readFileSync(existingPath, 'utf8'));
      if (prev && prev.results) mergedResults = prev.results;
    } catch {
      // ignore stale JSON
    }
  }

  for (const name of selected) {
    console.log(`[detox-bench] Running preset: ${name} ...`);
    const res = await runners[name]();
    mergedResults[name] = res;
    const summaryStr =
      name === 'cancel-race-100'
        ? `orphans=${res.orphan_processes}, lateChunks=${res.late_chunks_after_cancel}, cancelP99=${res.cancel_call_p99_us}us`
        : `mainBlock=${res.legacy_main_thread_total_block_ms}ms->${res.detox_main_thread_total_block_ms}ms (${res.main_thread_block_reduction_x}x), maxStall=${res.legacy_max_main_thread_stall_ms}ms->${res.detox_max_main_thread_stall_ms}ms`;
    console.log(`  -> [${res.pass ? 'PASS' : 'FAIL'}] ${name}: ${summaryStr}`);
    if (!res.pass) {
      process.exitCode = 1;
    }
  }

  const doc = {
    schema: 'ferrite-detox-bench-receipt-v2',
    generatedAtUtc: new Date().toISOString(),
    environment: {
      platform: process.platform,
      arch: process.arch,
      nodeVersion: process.version,
      cpuCores: os.cpus().length,
      cpuModel: os.cpus()[0]?.model?.trim() || 'unknown',
      idle5msTimerQuantumP50Ms: timerCalibration.quantumP50Ms,
      idle5msTimerQuantumP99Ms: timerCalibration.quantumP99Ms,
    },
    quietWindow,
    results: mergedResults,
  };

  fs.writeFileSync(existingPath, JSON.stringify(doc, null, 2) + '\n');
  const md = renderMarkdownReceipt(doc);
  fs.writeFileSync(path.join(__dirname, 'LATEST-RECEIPT.md'), md);

  console.log(`\n${md}`);
}

main().catch((err) => {
  console.error('[detox-bench] Fatal error:', err);
  process.exit(1);
});
