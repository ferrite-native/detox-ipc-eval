# `@ferrite/detox-ipc`

**Zero-jank native Rust N-API IPC, crash-recoverable SQLite WAL task queue, `<= 30 Hz` stream backpressure coalescer, and bounded Git-worktree graph runtime for Node.js & Electron.**

Prebuilt zero-network native `.node` binaries for `win32-x64-msvc`, `darwin-arm64`, and `linux-x64-gnu`.

---

## 30-Second Evaluation Install

```bash
npm install github:ferrite-native/detox-ipc-eval
npx detox-ipc-bench --preset all
```

Repository: [https://github.com/ferrite-native/detox-ipc-eval](https://github.com/ferrite-native/detox-ipc-eval)

---

## Measured Bug-Reproduction & Latency Receipts

Captured via `node bench/repro-suite.mjs --preset all` during a verified quiet CPU window (`12.1%` host load on Node `v22.22.3`):

| Preset | Target Bottleneck | Legacy Node/JS Stall | `@ferrite/detox-ipc` `p50` | `@ferrite/detox-ipc` `p95` | `@ferrite/detox-ipc` `p99` | Invariant Proof |
| :--- | :--- | ---: | ---: | ---: | ---: | :--- |
| `opencode-68417` | 25 linked git worktrees + 5x `100 tok/s` streams + WAL queue | `2059.1 ms` | `0.003 ms` (`3 us`) | `0.96 ms` (`960 us`) | **`7.194 ms`** (`7194 us`) | `286.2x` faster, `25/25` worktrees |
| `openbot-23031` | 4 concurrent multi-code-block stream bursts (`1040` chunks) | `24.4 ms` (`10656 Hz`) | `0 ms` (`0 us`) | `0.002 ms` (`2 us`) | **`0.003 ms`** (`3 us`) | `16 Hz` (`<=30 Hz`), `93.8%` IPC cut |
| `openmausbot` | 900 persistent session events + 300 watchdog routine checks | `3222.1 ms` total | `0.061 ms` (`61 us`) | `0.139 ms` (`139 us`) | **`0.236 ms`** (`236 us`) | `300/300` SHA-256 `O(delta)` verified |
| `cancel-race-100` | 100 randomized stream + worker subprocess cancel seeds | Race-prone late chunks | `0` late chunks | `0` orphan PIDs | **`0.005 ms`** (`5 us`) | `100/100` post-cancel pushes rejected |

---

## Quickstart (15-Minute Self-Selling Evaluation Mode)

Omit `licenseKey` to run at 100% native speed for **15 minutes (`900s`) or `10,000` coalesced batches** per process boot (`unlicensed_evaluation: true` in `diagnostics()`):

```ts
import { DetoxRuntime } from '@ferrite/detox-ipc';

const runtime = DetoxRuntime.init({
  licenseKey: process.env.FERRITE_DETOX_KEY, // Optional FDX1.<payload>.<ed25519_sig>
  dbPath: './agent-runtime.sqlite3',
  coalesceMs: 34, // <= 30 Hz renderer backpressure cap
});

runtime.onCoalescedBatch((batch) => {
  mainWindow.webContents.send('agent:stream-batch', batch);
});

runtime.pushStreamDelta('turn-42', 0, 'Streaming without main-thread freezes...');

const graph = await runtime.queryWorkspaceGraph({
  rootPath: process.cwd(),
  query: 'DetoxRuntime',
  mode: 'embedded', // or 'process' for Job-Object / PGID subprocess isolation
});

console.log(runtime.diagnostics());
// => { p50_us, p95_us, p99_us, coalesced_hz_max, wal_queue_depth, rss_bytes, licensed_to, unlicensed_evaluation }
```

---

## Commercial Binary Licensing

All license verification uses pure offline Ed25519 (`FDX1` compact tokens) with **zero network calls or telemetry**.

- **Commercial Binary License (Annual — `$2,400/yr`):** Covers 1 commercial Node.js/Electron application across `win32-x64-msvc`, `darwin-arm64`, and `linux-x64-gnu` + private `ferrite-detox-dist` repository access -> [https://buy.polar.sh/polar_cl_EIikq24FSbR1e7NslfWVysSp3Vumbxqz4Nhhe1ppuCA](https://buy.polar.sh/polar_cl_EIikq24FSbR1e7NslfWVysSp3Vumbxqz4Nhhe1ppuCA)
- **Enterprise Perpetual v1 Binary License (`$9,500` one-time):** Perpetual `v1.x` commercial binary license across `win32-x64-msvc`, `darwin-arm64`, and `linux-x64-gnu` + private `ferrite-detox-dist` release access -> [https://buy.polar.sh/polar_cl_hNW53xyNiyL3q3RgZqbJl9tblZgaexprss73J4BcRou](https://buy.polar.sh/polar_cl_hNW53xyNiyL3q3RgZqbJl9tblZgaexprss73J4BcRou)

See [LICENSE-COMMERCIAL.md](./LICENSE-COMMERCIAL.md) for full commercial binary EULA terms.