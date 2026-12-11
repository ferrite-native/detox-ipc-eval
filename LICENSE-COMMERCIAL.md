# FERRITE COMMERCIAL BINARY SOFTWARE LICENSE AGREEMENT (`@ferrite/detox-ipc`)

**Version 1.0 — Effective Upon Download, Installation, or Execution**

IMPORTANT — READ CAREFULLY: This Commercial Binary Software License Agreement ("**Agreement**") is a binding legal contract between the corporate entity or organization on whose behalf the Software is downloaded, installed, or executed ("**Licensee**") and Ferrite Native ("**Licensor**") governing Licensee's use of the `@ferrite/detox-ipc` precompiled native Node-API binary modules, JavaScript loader shims, TypeScript declaration files, benchmark harnesses, and accompanying documentation (collectively, the "**Software**").

By installing, copying, importing, or otherwise executing the Software, Licensee agrees to be bound by all terms of this Agreement.

---

## 1. Self-Selling Evaluation License Grant (15-Minute Runtime Cap)

Subject to strict compliance with Section 3, Licensor grants Licensee a non-exclusive, non-transferable, revocable, royalty-free **Evaluation License** solely for internal technical benchmarking, compatibility verification, and bug-reproduction testing:

1. **Unlicensed Evaluation Window:** When initialized without a cryptographically signed `FDX1` commercial license key, the Software executes at full native speed for up to **fifteen (15) minutes (`900` seconds)** or **ten thousand (`10,000`) coalesced stream batches** per process boot, whichever occurs first, after which runtime calls deterministically return `ERR_EVALUATION_LIMIT_REACHED`.
2. **No Production Deployment Under Evaluation:** Licensee shall NOT deploy, ship, bundle, or operate the Software in any production service, commercial desktop application, CI/CD fleet, or automated process-restarting wrapper designed to circumvent the 15-minute / 10,000-batch evaluation ceiling without an active Commercial License Key.

---

## 2. Commercial Binary License Scope

Upon full payment of applicable fees via Licensor's authorized Merchant of Record (Polar.sh) or Enterprise Purchase Order and provisioning of Licensee's dedicated Ed25519-watermarked production binary bundle via `https://portal.ferritenative.com`:

1. **Annual Commercial Binary Tier (`commercial-annual`):** Licensor grants Licensee a worldwide, non-exclusive, non-sublicensable license during the active paid subscription term (`365` days per billing cycle) to build, package via CI (`npx detox-ipc-preflight`), and distribute releases of **one (1) named commercial software application** owned and operated by Licensee across unlimited developer workstations and end-user desktop/server installations, and to download `v1.x` maintenance updates via `https://portal.ferritenative.com`. **Zero End-User Runtime Timebombs:** Application releases validly built and shipped to Licensee's end users during an active Annual subscription term contain zero end-user runtime expiration halts and continue operating on end-user devices without interruption; however, an active Annual subscription is strictly required to run CI release preflight (`npx detox-ipc-preflight`), access Customer Vault `.tgz` downloads, or build and distribute new application releases after the `365`-day build/maintenance window elapses.
2. **Enterprise Perpetual v1 Binary Tier (`enterprise-perpetual-v1`):** Licensor grants Licensee a perpetual, irrevocable (absent breach of Section 3), non-exclusive license to build (unlimited CI builds with non-expiring preflight), embed, link, and distribute unmodified `v1.x` `.node` binary releases of the Software within **one (1) named commercial software application** owned and operated by Licensee, with optional Enterprise Source-Code Escrow addendum eligibility.

---

## 3. Strict Restrictions & Anti-Reverse-Engineering Covenant

Licensee shall **NOT**, directly or indirectly, nor permit any employee, contractor, affiliate, or AI/automated agent to:

1. **Reverse Engineering & Decompilation:** Disassemble, decompile, decrypt, strip watermarks from, symbolize, lift to intermediate representation, or otherwise reverse-engineer any `.node` native binary module, except to the minimum extent expressly mandated by non-waivable applicable law after providing thirty (30) days' prior written notice to Licensor.
2. **Tampering & Key Circumvention:** Modify, patch, hook, or forge the embedded Ed25519 public key, `FDX1` token verification logic, or evaluation counters.
3. **Standalone Redistribution or Competing SDKs:** Resell, sublicense, rent, lease, publish to public package registries (including npmjs.org), or expose the Software's APIs directly as a standalone IPC, SQLite queue, stream-coalescing, or code-graph SDK/library competing with Licensor.
4. **Binary & Credential Confidentiality:** Redistribute Licensee's dedicated client-watermarked production `.tgz` / `.node` binaries or Customer Vault credentials in public repositories where third parties can extract and reuse them outside Licensee's compiled application distribution.

---

## 4. Intellectual Property Retention

The Software is **licensed, not sold**. Licensor retains sole and exclusive right, title, and interest in and to all proprietary Rust source code, algorithms, state machines, binary object code, trade secrets, trademarks, and all intellectual property rights therein. No source code rights are granted under this Agreement.

---

## 5. Warranty Disclaimer

THE SOFTWARE IS PROVIDED **"AS IS"** WITHOUT WARRANTY OF ANY KIND, EXPRESS, IMPLIED, OR STATUTORY, INCLUDING WITHOUT LIMITATION ANY IMPLIED WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, TITLE, OR NON-INFRINGEMENT. EVALUATION BENCHMARK RECEIPTS ARE PROVIDED FOR TECHNICAL VERIFICATION PRIOR TO PURCHASE.

---

## 6. Limitation of Liability

TO THE MAXIMUM EXTENT PERMITTED BY APPLICABLE LAW:
1. IN NO EVENT SHALL LICENSOR BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, EXEMPLARY, OR PUNITIVE DAMAGES, OR FOR ANY LOSS OF PROFITS, REVENUE, DATA, OR BUSINESS INTERRUPTION, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGES.
2. LICENSOR'S TOTAL CUMULATIVE LIABILITY ARISING OUT OF OR RELATED TO THIS AGREEMENT OR THE SOFTWARE, WHETHER IN CONTRACT, TORT, OR OTHERWISE, SHALL IN NO EVENT EXCEED THE **ACTUAL LICENSE FEES PAID BY LICENSEE TO LICENSOR FOR THE SOFTWARE DURING THE TWELVE (12) MONTHS IMMEDIATELY PRECEDING THE CLAIM** (OR ZERO DOLLARS (`$0.00`) FOR EVALUATION USE).

---

## 7. Termination & Governing Law

This Agreement terminates automatically without notice if Licensee breaches Section 1.2 or Section 3. Upon termination, Licensee must immediately cease all distribution and use of the Software and destroy all copies of Commercial License Keys in its possession. Sections 3, 4, 5, 6, and 7 survive termination.
