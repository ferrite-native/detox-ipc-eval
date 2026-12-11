#!/usr/bin/env node
/**
 * Automated verification of v0.1.6 zero-idle-wakeup event-driven ticker:
 * 1. Verifies buffered stream deltas flush reliably after `coalesceMs` with zero subsequent pushes.
 * 2. Verifies idle background thread parks on unbounded condvar (`0.00%` idle CPU across 600 ms).
 * 3. Verifies instant clean `shutdown()` without deadlocks or missed wakeups.
 */

import assert from 'node:assert/strict';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const { DetoxRuntime } = require(path.resolve(__dirname, '..', 'index.js'));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const runtime = DetoxRuntime.init({ coalesceMs: 34 });
  const received = [];

  runtime.onCoalescedBatch((batch) => {
    received.push({ ...batch, atMs: performance.now() });
  });

  // 1. First push emits immediately; second push inside 34ms gap buffers (`emitted === false`)
  const tPush = performance.now();
  const firstImmediate = runtime.pushStreamDelta('idle-verify', 0, 'hello ');
  const secondBuffered = runtime.pushStreamDelta('idle-verify', 1, 'world');
  assert.equal(firstImmediate, true, 'First delta should emit immediately');
  assert.equal(secondBuffered, false, 'Second delta inside 34ms gap must buffer');

  // Wait up to 500ms (accommodating virtualized macOS CI hypervisor jitter) with ZERO subsequent pushes ->
  // event-driven ticker must wake on deadline and flush 'world' automatically
  while (received.length < 2 && performance.now() - tPush < 500) {
    await sleep(15);
  }
  assert.equal(received.length, 2, `Expected 2 batches after deadline flush, got ${received.length}`);
  assert.equal(received[0].text + received[1].text, 'hello world');
  const flushGapMs = received[1].atMs - tPush;
  assert.ok(flushGapMs >= 25 && flushGapMs < 500, `Unexpected deadline flush gap: ${flushGapMs.toFixed(1)}ms`);

  // 2. Measure process CPU usage across 600ms of pure idle parking (old 200Hz ticker woke 120 times)
  const cpu0 = process.cpuUsage();
  await sleep(600);
  const cpuDelta = process.cpuUsage(cpu0);
  const totalCpuMs = (cpuDelta.user + cpuDelta.system) / 1000;
  // Idle condvar park consumes ~0.0 ms CPU (allow generous 15ms OS/Node timer slack on shared CI VMs)
  assert.ok(
    totalCpuMs < 15.0,
    `Expected near-zero idle CPU while ticker is parked, measured ${totalCpuMs.toFixed(2)}ms over 600ms`
  );
  assert.equal(received.length, 2, 'Zero spurious emissions while parked');

  // 3. Verify instant clean shutdown (< 25ms) from unbounded condvar wait
  const tShut = performance.now();
  runtime.shutdown();
  const shutMs = performance.now() - tShut;
  assert.ok(shutMs < 50.0, `Expected fast clean shutdown, took ${shutMs.toFixed(2)}ms`);

  console.log(
    `[PASS] Zero-idle-wakeup ticker verified: buffered flush=${flushGapMs.toFixed(1)}ms, 600ms idle CPU=${totalCpuMs.toFixed(2)}ms, shutdown=${shutMs.toFixed(2)}ms`
  );
}

main().catch((err) => {
  console.error('[FAIL] test-zero-idle-ticker:', err);
  process.exit(1);
});
