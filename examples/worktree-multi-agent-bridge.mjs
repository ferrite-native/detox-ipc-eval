/**
 * Drop-in Multi-Agent Git Worktree & Subprocess Graph Scanner
 * Eliminates >2s synchronous fs/git worktree stalls and orphan child processes on cancel.
 *
 * Run standalone demo:
 *   node examples/worktree-multi-agent-bridge.mjs
 */
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { DetoxRuntime } from '../index.js';

const dbPath = path.join(os.tmpdir(), `detox-worktree-demo-${process.pid}.sqlite3`);

const runtime = DetoxRuntime.init({
  licenseKey: process.env.FERRITE_DETOX_KEY,
  dbPath,
  coalesceMs: 34,
});

const result = await runtime.queryWorkspaceGraph({
  rootPath: process.cwd(),
  query: 'DetoxRuntime',
  mode: 'embedded', // Use 'process' for Job-Object (Win32) / PGID (Unix) isolated worker execution
});

const diag = runtime.diagnostics();
console.log('[Worktree Graph Bridge Demo]', {
  filesScanned: result.filesScanned,
  matchedSymbols: result.matchedSymbols.length,
  elapsedUs: result.elapsedUs,
  p99_us: diag.p99_us,
});

runtime.shutdown();
try { fs.unlinkSync(dbPath); } catch {}
