# `@ferrite/detox-ipc`

[![3-OS Benchmarks & Zero-Socket Audit](https://github.com/ferrite-native/detox-ipc-eval/actions/workflows/verify-binaries.yml/badge.svg)](https://github.com/ferrite-native/detox-ipc-eval/actions/workflows/verify-binaries.yml)
[![Latest Release](https://img.shields.io/github/v/release/ferrite-native/detox-ipc-eval?color=10b981&label=release)](https://github.com/ferrite-native/detox-ipc-eval/releases)

> **PUBLIC 15-MINUTE EVALUATION EDITION (`detox-ipc-eval`)** — Unlicensed processes run at 100% native speed for **15 minutes (`900s`) or `10,000` batches** per OS process boot before throwing `ERR_EVALUATION_LIMIT_REACHED`. Purchasing a license immediately unlocks an offline `FDX1` production key **plus** private access to **`ferrite-native/ferrite-detox-dist`** (commercial production kit, `npx detox-ipc-preflight` CI gate, air-gapped `.tgz` releases, and turnkey Electron ASAR / macOS Notarization configs).

**Zero-jank native Rust N-API IPC, crash-recoverable SQLite WAL task queue, `<= 30 Hz` stream backpressure coalescer, and bounded Git-worktree graph runtime for Node.js & Electron.**

Prebuilt zero-network native `.node` binaries for `win32-x64-msvc`, `darwin-arm64`, and `linux-x64-gnu` — **ABI-stable Node-API (zero `electron-rebuild` across Node 18–24+ and Electron 28–45+).**

---

## 30-Second Evaluation & Static Repo Jank Audit

```bash
npm install github:ferrite-native/detox-ipc-eval

# 1. Run all 4 live native Rust vs. Node.js torture benchmarks (30s):
npx detox-ipc-bench --preset all

# 2. Scan your own Electron / VS Code codebase for IPC floods, sync SQLite & orphan spawns (3s):
npx detox-ipc-bench --audit /path/to/your-app
```

Repository: [https://github.com/ferrite-native/detox-ipc-eval](https://github.com/ferrite-native/detox-ipc-eval) • Live Site & ROI Calculator: [https://ferrite-native.github.io/detox-ipc-eval/](https://ferrite-native.github.io/detox-ipc-eval/) • Security & Zero-Socket Proof: [SECURITY.md](./SECURITY.md)

---

## Measured Bug-Reproduction & Latency Receipts

Captured via `node bench/repro-suite.mjs --preset all` during a verified quiet CPU window (`11.8%` host load on Node `v22.22.3`):

| Preset | Target Bottleneck | Legacy Node/JS Stall | `@ferrite/detox-ipc` `p50` | `@ferrite/detox-ipc` `p95` | `@ferrite/detox-ipc` `p99` | Invariant Proof |
| :--- | :--- | ---: | ---: | ---: | ---: | :--- |
| `opencode-68417` | 25 linked git worktrees + 5x `100 tok/s` streams + WAL queue | `2329.2 ms` | `0.007 ms` (`7 us`) | `0.922 ms` (`922 us`) | **`6.488 ms`** (`6488 us`) | `359x` faster, `25/25` worktrees |
| `openbot-23031` | 4 concurrent multi-code-block stream bursts (`1040` chunks) | `33.7 ms` (`7715 Hz`) | `0 ms` (`0 us`) | `0.004 ms` (`4 us`) | **`0.009 ms`** (`9 us`) | `16 Hz` (`<=30 Hz`), `93.8%` IPC cut |
| `openmausbot` | 900 persistent session events + 300 watchdog routine checks | `2369.7 ms` total | `0.062 ms` (`62 us`) | `0.184 ms` (`184 us`) | **`0.422 ms`** (`422 us`) | `300/300` SHA-256 `O(delta)` verified |
| `cancel-race-100` | 100 randomized stream + worker subprocess cancel seeds | Race-prone late chunks | `0` late chunks | `0` orphan PIDs | **`0.006 ms`** (`6 us`) | `100/100` post-cancel pushes rejected |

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

## Drop-In Integration Templates & Security/ROI Brief

- **Electron `ipcMain` Coalescer (`<= 30 Hz`):** [`examples/electron-main-coalescer.mjs`](./examples/electron-main-coalescer.mjs)
- **VS Code `ExtensionHost` SQLite WAL Queue:** [`examples/vscode-exthost-wal-queue.mjs`](./examples/vscode-exthost-wal-queue.mjs)
- **Multi-Agent Git Worktree Graph Scanner:** [`examples/worktree-multi-agent-bridge.mjs`](./examples/worktree-multi-agent-bridge.mjs)
- **1-Page CTO ROI & Security Brief (Zero Telemetry / Air-Gap Proof):** [`ROI-AND-SECURITY.md`](./ROI-AND-SECURITY.md)
- **Zero-Socket Dynamic Import Audit, `SHA256SUMS.txt` & ABI Policy:** [`SECURITY.md`](./SECURITY.md)

---

## Public Trial (`detox-ipc-eval`) vs. Paid Production Repo (`ferrite-detox-dist`)

| Capability | Public Trial (`detox-ipc-eval`) | Paid Production (`ferrite-detox-dist`) |
| :--- | :--- | :--- |
| **Runtime Speed & Zero-Idle-Wakeup (`0.00%` CPU)** | 100% native speed | 100% native speed |
| **Process Runtime Limit** | Hard-stops at **`15 min` / `10,000` batches** (`ERR_EVALUATION_LIMIT_REACHED`) | **Unlimited continuous production runtime** (`FDX1` offline Ed25519 key) |
| **CI/CD License & Binary Preflight CLI** | Not included | **`npx detox-ipc-preflight`** (`SHA256SUMS`, expiry horizon & `FDX1` CI gate) |
| **Turnkey Electron Packaging & macOS Notarization Kit** | Minimal `.mjs` snippets only | **`production/electron-packaging/`** (`electron-builder`, `electron-forge`, Vite & `entitlements.mac.plist`) |
| **Production TypeScript Lifecycle Controllers** | Not included | **`production/adapters/`** (Electron `before-quit` multi-window & VS Code `Disposable` controllers) |
| **Air-Gapped Offline `.tgz` Tarball Releases** | GitHub eval clone only | **Immutable `ferrite-detox-ipc-<ver>.tgz`** assets for Artifactory / Nexus / `vendor/` |

---

## Commercial Binary Licensing

All license verification uses pure offline Ed25519 (`FDX1` compact tokens) with **zero network calls or telemetry**.

- **Commercial Binary License (Annual — `$2,400/yr`):** Covers 1 commercial Node.js/Electron application across `win32-x64-msvc`, `darwin-arm64`, and `linux-x64-gnu` + private `ferrite-detox-dist` repository access -> [https://buy.polar.sh/polar_cl_EIikq24FSbR1e7NslfWVysSp3Vumbxqz4Nhhe1ppuCA](https://buy.polar.sh/polar_cl_EIikq24FSbR1e7NslfWVysSp3Vumbxqz4Nhhe1ppuCA)
- **Enterprise Perpetual v1 Binary License (Self-Serve — `$9,500` one-time):** Perpetual `v1.x` commercial binary license across `win32-x64-msvc`, `darwin-arm64`, and `linux-x64-gnu` + private `ferrite-detox-dist` release access -> [https://buy.polar.sh/polar_cl_hNW53xyNiyL3q3RgZqbJl9tblZgaexprss73J4BcRou](https://buy.polar.sh/polar_cl_hNW53xyNiyL3q3RgZqbJl9tblZgaexprss73J4BcRou)
- **Turnkey 2-Week Rust Transplant + Perpetual License (`$19,500` fixed-fee):** Done-For-You PR integration into your Electron main process, before/after `p99` & `0 Hz` idle-wakeup audit receipt on your repository, 3-OS CI wiring, and Enterprise Perpetual v1 `FDX1` license -> [https://ferrite-native.github.io/detox-ipc-eval/transplant.html](https://ferrite-native.github.io/detox-ipc-eval/transplant.html)

See [LICENSE-COMMERCIAL.md](./LICENSE-COMMERCIAL.md) for full commercial binary EULA terms.

---

## Direct Engineering & Enterprise Contact

Have an Electron / VS Code `ExtensionHost` architecture question, want a tailored 15-line integration patch, or need a corporate PO / invoice / source-escrow addendum?

- **Direct Engineering & Procurement Email:** [`alezworks.dev@gmail.com`](mailto:alezworks.dev@gmail.com?subject=%5BDetox-IPC%20Inbound%5D%20Engineering%20%2F%20Licensing%20Inquiry) *(zero sales calls required)*
- **Public Technical Q&A:** [GitHub Discussions](https://github.com/ferrite-native/detox-ipc-eval/discussions)
- **Private Security Advisory:** [GitHub Security](https://github.com/ferrite-native/detox-ipc-eval/security/advisories/new)