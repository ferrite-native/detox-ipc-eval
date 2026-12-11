/**
 * Drop-in VS Code ExtensionHost Off-Thread SQLite WAL Queue & Session Ledger
 * Eliminates `Extension host did not respond` and `SQLITE_BUSY` main-thread stalls.
 *
 * Run standalone demo:
 *   node examples/vscode-exthost-wal-queue.mjs
 */
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { DetoxRuntime } from '../index.js';

const dbPath = path.join(os.tmpdir(), `detox-exthost-demo-${process.pid}.sqlite3`);

const runtime = DetoxRuntime.init({
  licenseKey: process.env.FERRITE_DETOX_KEY,
  dbPath,
  coalesceMs: 34,
});

// Enqueue 50 crash-recoverable agent tool tasks + append hash-chained ledger events off-thread
for (let i = 0; i < 50; i++) {
  await runtime.enqueueTask({
    queueName: 'exthost-agent',
    kind: 'workspace_edit',
    payloadJson: JSON.stringify({ step: i }),
  });
  await runtime.appendLedgerEvent('session-alpha', 'tool_call', JSON.stringify({ seq: i }));
}

const claimed = await runtime.claimNextTask('exthost-agent', 'worker-1');
if (claimed) {
  await runtime.completeTask(claimed.id, 'worker-1', true, '{"ok":true}');
}

const check = await runtime.querySessionRoutine('session-alpha', 0);
const diag = runtime.diagnostics();
console.log('[VS Code ExtensionHost WAL Demo]', {
  ledgerEventsVerified: check.totalEvents,
  sha256ChainValid: check.chainValid,
  wal_p99_us: diag.p99_us,
});

runtime.shutdown();
try { fs.unlinkSync(dbPath); } catch {}
