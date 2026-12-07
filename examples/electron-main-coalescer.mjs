/**
 * Drop-in Electron Main-Process IPC Backpressure Coalescer (`<= 30 Hz`)
 * Eliminates renderer freezes when streaming parallel multi-code-block LLM outputs.
 *
 * Run standalone demo:
 *   node examples/electron-main-coalescer.mjs
 */
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { DetoxRuntime } from '../index.js';

const dbPath = path.join(os.tmpdir(), `detox-electron-demo-${process.pid}.sqlite3`);

const runtime = DetoxRuntime.init({
  // Omit licenseKey for 15-minute / 10,000-batch native evaluation mode:
  licenseKey: process.env.FERRITE_DETOX_KEY,
  dbPath,
  coalesceMs: 34, // Caps webContents.send() dispatches to <= 30 Hz off libuv
});

let rendererFramesSent = 0;
runtime.onCoalescedBatch((batch) => {
  rendererFramesSent++;
  // In Electron Main Process, replace with:
  // mainWindow.webContents.send('agent:stream-batch', batch);
});

// Simulate 500 rapid token chunks arriving from an LLM / PTY child stream
for (let seq = 0; seq < 500; seq++) {
  runtime.pushStreamDelta('turn-demo-1', seq, `token_${seq} `);
}
runtime.finishStream('turn-demo-1');

await new Promise((r) => setTimeout(r, 90));
const diag = runtime.diagnostics();
console.log('[Electron Coalescer Demo]', {
  rawChunksPushed: 500,
  rendererIpcDispatches: rendererFramesSent,
  ipcReductionPct: Number(((1 - rendererFramesSent / 500) * 100).toFixed(1)),
  p99_us: diag.p99_us,
  coalesced_hz_max: diag.coalesced_hz_max,
});

runtime.shutdown();
try { fs.unlinkSync(dbPath); } catch {}
