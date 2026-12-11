# Security, Provenance & ABI Continuity Policy — `@ferrite/detox-ipc`

Ferrite Native designs native Rust systems libraries for security-sensitive developer IDEs, enterprise Electron applications, and air-gapped workstations. Because commercial native addons run in-process inside Node.js and Electron, **every public release binary is continuously audited in public GitHub Actions CI across Windows x64, macOS Apple Silicon (`darwin-arm64`), macOS Intel (`darwin-x64`), Linux x64, and Linux ARM64**.

---

## 1. Zero-Network / Zero-Telemetry Guarantee (Publicly Verifiable)

`@ferrite/detox-ipc` contains **zero networking code**, **zero HTTP/WebSocket clients**, **zero DNS resolvers**, and **zero telemetry beacons**.

### How to Verify Locally (Without Trusting Documentation)
Any security reviewer can inspect the OS dynamic import table of our `.node` binaries in 5 seconds (and inspect our live GitHub Actions logs in [`.github/workflows/verify-binaries.yml`](https://github.com/ferrite-native/detox-ipc-eval/actions)):

- **Linux (`linux-x64-gnu` & `linux-arm64-gnu`):**
  ```bash
  nm -D detox-ipc.linux-x64-gnu.node | grep -Ei 'socket|connect|getaddrinfo|curl|ssl'
  nm -D detox-ipc.linux-arm64-gnu.node | grep -Ei 'socket|connect|getaddrinfo|curl|ssl'
  # Expected: 0 matches (only libc, libpthread, libdl, libm, and napi_* symbols)
  ```
- **macOS (`darwin-arm64` & `darwin-x64`):**
  ```bash
  otool -L detox-ipc.darwin-arm64.node detox-ipc.darwin-x64.node
  nm -gU detox-ipc.darwin-arm64.node
  # Expected: links only /usr/lib/libSystem.B.dylib + dynamic_lookup for Node-API
  ```
- **Windows (`win32-x64-msvc`):**
  ```powershell
  dumpbin /DEPENDENTS detox-ipc.win32-x64-msvc.node
  # Expected: KERNEL32.dll, NTDLL.dll, BCRYPTPRIMITIVES.dll, VCRUNTIME140.dll — ZERO WS2_32.dll, WINHTTP.dll, or WININET.dll
  ```

---

## 2. Zero-Token Pre-Stamped Offline Cryptographic Licensing & Zero End-User Runtime Timebombs (`v0.1.10+`)

Each paying organization downloads a dedicated, client-bound `ferrite-detox-ipc-<version>.tgz` bundle from their authenticated Customer Vault (`https://portal.ferritenative.com`) with an Ed25519-signed cryptographic license pre-embedded directly inside all 5 `.node` binaries (`win32-x64-msvc`, `darwin-arm64`, `darwin-x64`, `linux-x64-gnu`, `linux-arm64-gnu`) and verified in-memory in `< 50 us`:
- **Zero exposed secrets:** Customers never store or bundle a raw license token string in JavaScript, `.env`, CI logs, or Electron `app.asar` (`DetoxRuntime.init({ dbPath })`).
- **Zero End-User Runtime Timebombs (Enterprise Continuity Guarantee):** Once a valid commercial Ed25519 signature is verified inside a shipped `.node` binary, `@ferrite/detox-ipc` **never** throws `ERR_LICENSE_EXPIRED` or drops IPC batches on end-user machines—even if an end user runs a 13-month-old desktop release or an air-gapped workstation with a skewed wall clock. Annual subscription validity is enforced strictly at **build/CI packaging boundaries** (`npx detox-ipc-preflight` exits non-zero when an Annual build/maintenance window expires) and **Customer Vault `.tgz` downloads** (`https://portal.ferritenative.com`), while the `$9,500` **Enterprise Perpetual v1 License** grants permanent unlimited CI builds across `v1.x` plus source-escrow eligibility.
- **Zero license servers:** Your application will never stall, fail open, or fail closed due to an external outage or corporate firewall rule.
- **Air-Gap Ready:** Fully operational inside classified, VPC-isolated, and offline enterprise workstations.

---

## 3. Zero `electron-rebuild` — Forward-Compatible Node-API (N-API) C-ABI

Unlike legacy V8/NAN native modules (`better-sqlite3`, `node-pty`) that break with `NODE_MODULE_VERSION` mismatches on every Electron upgrade and force end-developers to install Python + Visual Studio C++ Build Tools:
- `@ferrite/detox-ipc` targets stable **Node-API (N-API C-ABI)** with embedded SQLite (`rusqlite` bundled C amalgamation compiled directly into the Rust binary).
- **One single prebuilt binary** runs unmodified across **Node.js 18, 20, 22, and 24+** and **Electron 28 through Electron 45+** with **zero `electron-rebuild` steps**.

---

## 4. Subprocess & Memory Safety

- **Rust Memory Safety:** Implemented in Rust (`2021` edition) with stripped release binaries (`0` PDB paths, `0` debug symbol leaks) and published `SHA256SUMS.txt` digests on every GitHub Release.
- **Zero Orphan Processes:** Out-of-process worker mode confines child trees via kernel-enforced **Win32 Job Objects (`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`)** on Windows and **PGID process groups** on macOS/Linux—verified across 100 randomized cancellation seeds on every CI run.

---

## 5. Enterprise Continuity & Source-Code Escrow Option

- **Perpetual Binary Rights:** The `$9,500` **Enterprise Perpetual v1 License** grants permanent, non-expiring (`exp: "perpetual"`) commercial rights across all `v1.x` binaries with zero recurring fees.
- **Enterprise Source Escrow:** Organizations purchasing the Enterprise Perpetual license that require business-continuity source escrow (releasing buildable Rust workspace source in the event Ferrite Native ever discontinues maintenance for >90 days) may request our standard escrow addendum post-checkout.

---

## 6. Vulnerability Reporting & Enterprise Security Contact

To report a security issue or request enterprise security review artifacts (`SHA256SUMS.txt` verification, SBOM crate list, W-8BEN/vendor onboarding, or source-escrow addendum):
- **Direct Engineering & Security Email:** [`alec@ferritenative.com`](mailto:alec@ferritenative.com?subject=%5BDetox-IPC%20Security%5D%20Security%20Review%20%2F%20Advisory)
- **Encrypted GitHub Security Advisory:** [`github.com/ferrite-native/detox-ipc-eval/security/advisories/new`](https://github.com/ferrite-native/detox-ipc-eval/security/advisories/new)
