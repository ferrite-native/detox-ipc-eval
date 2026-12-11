# `@ferrite/detox-ipc`

[![5-Arch Benchmarks & Zero-Socket Audit](https://github.com/ferrite-native/detox-ipc-eval/actions/workflows/verify-binaries.yml/badge.svg)](https://github.com/ferrite-native/detox-ipc-eval/actions/workflows/verify-binaries.yml)
[![Latest Release](https://img.shields.io/github/v/release/ferrite-native/detox-ipc-eval?color=10b981&label=release)](https://github.com/ferrite-native/detox-ipc-eval/releases)

**Official Website & ROI Calculator:** [https://ferritenative.com](https://ferritenative.com) • **Browser Jank Scanner:** [https://ferritenative.com/audit.html](https://ferritenative.com/audit.html) • **Customer Vault:** [https://portal.ferritenative.com](https://portal.ferritenative.com)

> **PUBLIC 15-MINUTE EVALUATION EDITION (`detox-ipc-eval`)** — Unlicensed processes run at 100% native speed for **15 minutes (`900s`) or `10,000` batches** per OS process boot before throwing `ERR_EVALUATION_LIMIT_REACHED`. Purchasing a license immediately provisions a single-use onboarding link to [`portal.ferritenative.com`](https://portal.ferritenative.com), where you download your organization's **dedicated, pre-licensed zero-token `.tgz` production bundle** (`npx detox-ipc-preflight` CI gate, turnkey Electron ASAR / macOS Notarization configs, and zero license key strings ever needed in JavaScript or `app.asar`).

**Zero-jank native Rust N-API IPC, crash-recoverable SQLite WAL task queue, `<= 30 Hz` stream backpressure coalescer, and bounded Git-worktree graph runtime for Node.js & Electron.**

Prebuilt zero-network native `.node` binaries for `win32-x64-msvc`, `darwin-arm64` (Apple Silicon), `darwin-x64` (Intel Mac), `linux-x64-gnu`, and `linux-arm64-gnu` — **ABI-stable Node-API (zero `electron-rebuild` across Node 18–24+ and Electron 28–45+).**

---

## 30-Second Evaluation & Static Repo Jank Audit

```bash
npm install github:ferrite-native/detox-ipc-eval

# 1. Run all 4 live native Rust vs. Node.js torture benchmarks (30s):
npx detox-ipc-bench --preset all

# 2. Scan your own Electron / VS Code codebase for IPC floods, sync SQLite & orphan spawns (3s):
npx detox-ipc-bench --audit /path/to/your-app
```

Website & ROI Calculator: [https://ferritenative.com](https://ferritenative.com) • Live Browser Jank Scanner: [https://ferritenative.com/audit.html](https://ferritenative.com/audit.html) • Security & Zero-Socket Proof: [SECURITY.md](./SECURITY.md)

---

## Measured Apples-to-Apples Main-Thread Jank & Latency Receipts

Captured via `node bench/repro-suite.mjs --preset all` during a verified quiet CPU window (`3.3%` host load on Node `v22.22.3`, with an active `5 ms` `setInterval` event-loop lag probe and undiluted per-operation distributions — see [`bench/LATEST-RECEIPT.md`](./bench/LATEST-RECEIPT.md)):

| Preset | Target Bottleneck | Legacy Main-Thread Total Block | Detox Main-Thread Total Block | Event-Loop Lag `p99` (Legacy -> Detox) | Undiluted Per-Op Latency | Invariant Proof |
| :--- | :--- | ---: | ---: | ---: | :--- | :--- |
| `opencode-68417` | 25 linked Git worktrees (cold + 10 waves) + 5x `100 tok/s` + WAL | `2018 ms` (`220.38 ms` max wave stall) | **`9.82 ms`** (`205.5x` less) | `205.51 ms` -> **`0.94 ms`** | `76.09 ms` cold 25-wt / **`9.11 ms`** wave `p99` | `25/25` worktrees, `5/5` lossless streams |
| `openbot-23031` | 4 concurrent multi-code-block bursts (`1280` fenced chunks) | `81.78 ms` (`1280` raw flushes) | **`8.56 ms`** (`9.6x` less) | `8.2 ms` -> **`0.56 ms`** | **`1 us`** `p50` / **`28 us`** `p99` push (vs `324 us`) | `32` frames (`8 Hz <= 30 Hz`), **`97.5%`** IPC cut |
| `openmausbot` | 900 persistent session events + 300 SHA-256 routine checks | `2380 ms` | **`11.12 ms`** (`214x` less) | `72.38 ms` -> **`0.71 ms`** | **`0.123 ms`** `p50` / **`0.563 ms`** `p99` WAL append | `300/300` SHA-256 `O(delta)` verified |
| `cancel-race-100` | 100 randomized stream + worker subprocess cancel seeds | Race-prone / zombie PIDs | **`0` late chunks / `0` orphan PIDs** | Deterministic atomic gate | **`1 us`** `p50` / **`4.032 ms`** `p99` cancel | `100/100` post-cancel pushes rejected |

---

## Quickstart (15-Minute Self-Selling Evaluation Mode)

Omit `licenseKey` to run at 100% native speed for **15 minutes (`900s`) or `10,000` coalesced batches** per process boot (`unlicensed_evaluation: true` in `diagnostics()`):

```ts
import { DetoxRuntime } from '@ferrite/detox-ipc';

const runtime = DetoxRuntime.init({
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

## Drop-In Integration Templates & Security/ROI Brief

- **Electron `ipcMain` Coalescer (`<= 30 Hz`):** [`examples/electron-main-coalescer.mjs`](./examples/electron-main-coalescer.mjs)
- **VS Code `ExtensionHost` SQLite WAL Queue:** [`examples/vscode-exthost-wal-queue.mjs`](./examples/vscode-exthost-wal-queue.mjs)
- **Multi-Agent Git Worktree Graph Scanner:** [`examples/worktree-multi-agent-bridge.mjs`](./examples/worktree-multi-agent-bridge.mjs)
- **1-Page CTO ROI & Security Brief (Zero Telemetry / Air-Gap Proof):** [`ROI-AND-SECURITY.md`](./ROI-AND-SECURITY.md)
- **Zero-Socket Dynamic Import Audit, `SHA256SUMS.txt` & ABI Policy:** [`SECURITY.md`](./SECURITY.md)

---

## Public Trial (`detox-ipc-eval`) vs. Licensed Customer Vault (`portal.ferritenative.com`)

| Capability | Public Trial (`detox-ipc-eval`) | Licensed Production (`portal.ferritenative.com`) |
| :--- | :--- | :--- |
| **Runtime Speed & Zero-Idle-Wakeup (`0.00%` CPU)** | 100% native speed | 100% native speed |
| **Process Runtime Limit** | Hard-stops at **`15 min` / `10,000` batches** (`ERR_EVALUATION_LIMIT_REACHED`) | **Unlimited continuous production runtime** (precompiled into your dedicated binary—zero JS key) |
| **Zero-Token Binary Architecture** | Unstamped 15-minute evaluation build | **Dedicated client-bound `.node` binaries** (no plaintext key to leak in JS, `.env`, or `app.asar`) |
| **CI/CD Production Preflight CLI** | Not included | **`npx detox-ipc-preflight`** (zero-secret binary integrity & validity CI gate) |
| **Turnkey Electron Packaging & macOS Notarization Kit** | Minimal `.mjs` snippets only | **`production/electron-packaging/`** (`electron-builder`, `electron-forge`, Vite & `entitlements.mac.plist`) |
| **Production TypeScript Lifecycle Controllers** | Not included | **`production/adapters/`** (Electron `before-quit` multi-window & VS Code `Disposable` controllers) |

---

## Commercial Binary Licensing

All commercial verification runs 100% offline inside your dedicated native `.node` binary with **zero network calls, zero telemetry, and zero exposed license strings in JavaScript**.

- **Commercial Binary License (Annual — `$2,400/yr`):** Covers 1 commercial Node.js/Electron application across all 5 prebuilt targets (`win32-x64-msvc`, `darwin-arm64`, `darwin-x64`, `linux-x64-gnu`, `linux-arm64-gnu`) + dedicated zero-token `.tgz` delivery via `portal.ferritenative.com` -> [https://buy.polar.sh/polar_cl_EIikq24FSbR1e7NslfWVysSp3Vumbxqz4Nhhe1ppuCA](https://buy.polar.sh/polar_cl_EIikq24FSbR1e7NslfWVysSp3Vumbxqz4Nhhe1ppuCA)
- **Enterprise Perpetual v1 Binary License (Self-Serve — `$9,500` one-time):** Perpetual `v1.x` commercial binary license across all 5 prebuilt targets (`win32-x64-msvc`, `darwin-arm64`, `darwin-x64`, `linux-x64-gnu`, `linux-arm64-gnu`) + dedicated zero-token `.tgz` delivery via `portal.ferritenative.com` -> [https://buy.polar.sh/polar_cl_hNW53xyNiyL3q3RgZqbJl9tblZgaexprss73J4BcRou](https://buy.polar.sh/polar_cl_hNW53xyNiyL3q3RgZqbJl9tblZgaexprss73J4BcRou)
- **Turnkey 2-Week Rust Transplant + Perpetual License (`$19,500` fixed-fee):** Done-For-You PR integration into your Electron main process, before/after `p99` & `0 Hz` idle-wakeup audit receipt on your repository, 5-arch CI wiring, and dedicated Enterprise Perpetual v1 production binaries -> [https://ferritenative.com/transplant.html](https://ferritenative.com/transplant.html)

See [LICENSE-COMMERCIAL.md](./LICENSE-COMMERCIAL.md) for full commercial binary EULA terms.

---

## Direct Engineering & Enterprise Contact

Have an Electron / VS Code `ExtensionHost` architecture question, want a tailored 15-line integration patch, or need a corporate PO / invoice / source-escrow addendum?

- **Direct Engineering & Procurement Email:** [`alec@ferritenative.com`](mailto:alec@ferritenative.com?subject=%5BDetox-IPC%20Inbound%5D%20Engineering%20%2F%20Licensing%20Inquiry) *(zero sales calls required)*
- **Public Technical Q&A:** [GitHub Discussions](https://github.com/ferrite-native/detox-ipc-eval/discussions)
- **Private Security Advisory:** [GitHub Security](https://github.com/ferrite-native/detox-ipc-eval/security/advisories/new)