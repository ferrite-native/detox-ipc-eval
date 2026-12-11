# `@ferrite/detox-ipc` — Engineering ROI & Security Architecture Brief

*Prepared for CTOs, VPs of Engineering, and Security Reviewers evaluating `@ferrite/detox-ipc`.*

---

## 1. Security, Privacy & Air-Gap Guarantees

- **Zero Network Calls / Zero Telemetry (CI-Verified):** `@ferrite/detox-ipc` imports **zero** OS socket, HTTP, TLS, or DNS libraries (`0` `ws2_32.dll`, `winhttp.dll`, `libcurl`, or `getaddrinfo` symbols—continuously verified in public GitHub Actions across Windows x64, macOS Apple Silicon + Intel, and Linux x64 + ARM64). Safe for air-gapped enterprise, financial, defense, and local-first environments. See [`SECURITY.md`](./SECURITY.md).
- **Zero `electron-rebuild` (ABI-Stable N-API):** Compiled against stable **Node-API (N-API C-ABI)** with bundled SQLite—one prebuilt binary runs unmodified across **Node.js 18–24+** and **Electron 28–45+** with zero `NODE_MODULE_VERSION` mismatches or C++ build-tool headaches.
- **Zero-Token Pre-Stamped Offline Ed25519 Licensing & Zero Runtime Timebombs (`v0.1.10+`):** Each licensed team downloads a client-bound `.tgz` from `portal.ferritenative.com` with their Ed25519-signed license pre-embedded inside all 5 `.node` binaries (`< 50 us` local verification, zero JS tokens in `.env` or `app.asar`). Shipped end-user desktop builds **never** expire or halt at runtime; Annual subscription windows are enforced strictly in CI (`npx detox-ipc-preflight`) and Customer Vault downloads, and Enterprise Perpetual licensees may request source-code continuity escrow.
- **Memory & Process Safety:** Written in Rust (`edition = 2021`) compiled to native N-API C-ABI addons (`win32-x64-msvc`, `darwin-arm64`, `darwin-x64`, `linux-x64-gnu`, `linux-arm64-gnu`). Out-of-process workspace workers spawn cleanly under `ELECTRON_RUN_AS_NODE=1` (`app.asar.unpacked`) inside OS-enforced **Win32 Job Objects (`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`)** on Windows and **PGID process groups** on macOS/Linux—verified across 100 randomized cancellation seeds with **`0` orphan child PIDs** and **`0` late post-cancel chunks**.

---

## 2. Build vs. Buy Engineering Math

| Dimension | Building & Maintaining In-House | Drop-In `@ferrite/detox-ipc` |
| :--- | :--- | :--- |
| **Engineering Time** | **3–5 Senior Systems Engineer Weeks** (`libuv` TSFN coalescing, SQLite WAL `BEGIN IMMEDIATE` CAS, Windows Job Objects + Unix PGIDs, 3-OS CI cross-compilation) | **< 30 Minutes** (`npm install` + 12-line `DetoxRuntime.init` adapter) |
| **Direct Engineering Cost** | **`$12,000 – $22,000`** in initial sprint opportunity cost + ongoing Electron/Node ABI maintenance | **`$2,400 / yr`** Annual • **`$9,500`** Self-Serve Perpetual • **`$19,500`** Turnkey 2-Week DFY Transplant |
| **Measured Main-Thread Impact** | Uncoalesced `webContents.send` / main-process `better-sqlite3` & worktree stalls (`220 ms` single-wave freezes, `205.5 ms` event-loop lag `p99`, `2,018–2,380 ms` cumulative `libuv` blocking) | **`0.56 – 0.94 ms` event-loop lag `p99`** (`205x–214x` less main-thread blocking, `<= 30 Hz` renderer backpressure cap, `97.5%` IPC reduction, `0.56 ms` off-thread WAL append `p99`) |

---

## 3. 30-Second Technical Verification (No Signup Required)

Engineers can benchmark on your own hardware and codebase before procurement:

```bash
npm install github:ferrite-native/detox-ipc-eval
npx detox-ipc-bench --preset all
```

Drop-in integration templates included in [`examples/`](./examples):
- [`examples/electron-main-coalescer.mjs`](./examples/electron-main-coalescer.mjs) — Electron `ipcMain` `<= 30 Hz` stream backpressure coalescer
- [`examples/vscode-exthost-wal-queue.mjs`](./examples/vscode-exthost-wal-queue.mjs) — VS Code `ExtensionHost` off-thread SQLite WAL CAS queue & SHA-256 session ledger
- [`examples/worktree-multi-agent-bridge.mjs`](./examples/worktree-multi-agent-bridge.mjs) — Multi-worktree symbol/import graph scanner

---

## 4. Self-Serve Procurement & Licensing

- **Commercial Binary License (Annual — `$2,400/yr`):** Covers 1 commercial Node.js/Electron application across Windows x64, macOS ARM64 + Intel x64, and Linux x64 + ARM64 + dedicated pre-licensed zero-token `.tgz` delivery via `portal.ferritenative.com` -> [Purchase Annual License](https://buy.polar.sh/polar_cl_EIikq24FSbR1e7NslfWVysSp3Vumbxqz4Nhhe1ppuCA)
- **Enterprise Perpetual v1 Binary License (Self-Serve — `$9,500` one-time):** Perpetual `v1.x` commercial binary license with zero recurring renewals + dedicated pre-licensed zero-token `.tgz` delivery via `portal.ferritenative.com` -> [Purchase Perpetual License](https://buy.polar.sh/polar_cl_hNW53xyNiyL3q3RgZqbJl9tblZgaexprss73J4BcRou)
- **Turnkey 2-Week Rust Transplant + Perpetual License (`$19,500` fixed-fee):** Done-For-You PR integration into your Electron main process, before/after `p99` & idle-wakeup receipt on your repository, 5-arch CI wiring, and dedicated Enterprise Perpetual v1 production binaries -> [Reserve Turnkey Transplant](https://ferritenative.com/transplant.html)

See [`LICENSE-COMMERCIAL.md`](./LICENSE-COMMERCIAL.md) for standard commercial binary EULA terms.

---

## Direct Engineering & Enterprise Procurement Contact

- **Official Website, Browser Jank Scanner & Pricing:** [`https://ferritenative.com`](https://ferritenative.com) • [`https://ferritenative.com/audit.html`](https://ferritenative.com/audit.html)
- **Licensed Customer Vault:** [`https://portal.ferritenative.com`](https://portal.ferritenative.com)
- **Email (Architecture Questions, 15-Line Adapter Patch, or Enterprise PO / Invoice):** [`alec@ferritenative.com`](mailto:alec@ferritenative.com?subject=%5BDetox-IPC%20Inbound%5D%20Engineering%20%2F%20Enterprise%20Inquiry)
- **Public Technical Q&A:** [`github.com/ferrite-native/detox-ipc-eval/discussions`](https://github.com/ferrite-native/detox-ipc-eval/discussions)
- **Private Security Review:** [`github.com/ferrite-native/detox-ipc-eval/security/advisories/new`](https://github.com/ferrite-native/detox-ipc-eval/security/advisories/new)
