# `@ferrite/detox-ipc` — Apples-to-Apples Main-Thread Jank & Latency Receipt

- **Timestamp (UTC):** `2026-12-09T15:50:54.559Z`
- **Platform / Runtime:** `win32-x64` | Node `v22.22.3` | Logical Cores: `32`
- **Quiet-CPU Gate:** `PASS` (System CPU `3.3%`, waited `1823 ms`)

## 1. Main-Thread Synchronous Blocking & Event-Loop Lag (5 ms Probe)

| Preset | Workload | Legacy Main-Thread Total Block | Detox Main-Thread Total Block | Legacy Max Single-Turn Stall | Detox Max Single-Turn Stall | Event-Loop Lag `p99` (Legacy -> Detox) | Gate |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | :---: |
| `opencode-68417` | 25 Git worktrees (cold + 10 waves) + 5x 100 tok/s + WAL | `2018.0 ms` | **`9.82 ms`** (`205.5x` less) | `220.38 ms` | **`2.043 ms`** | `205.5 ms` -> **`0.94 ms`** | **PASS** |
| `openbot-23031` | 4x multi-code-block bursts (`1280` chunks) | `81.78 ms` | **`8.56 ms`** (`9.6x` less) | `8.07 ms` | **`0.210 ms`** | `8.20 ms` -> **`0.56 ms`** | **PASS** |
| `openmausbot` | 900 state events + 300 SHA-256 routine checks | `2380.0 ms` | **`11.12 ms`** (`214x` less) | `14.69 ms` | **`0.298 ms`** | `72.4 ms` -> **`0.71 ms`** | **PASS** |
| `cancel-race-100` | 100-seed stream + out-of-process worker cancellation fuzz | Race-prone / zombie PIDs | `0` late chunks / `0` orphan PIDs | N/A | **`4.032 ms`** (`4032 us` cancel `p99`) | `100/100` post-cancel pushes rejected | **PASS** |

## 2. Undiluted Per-Operation Latency Breakdown (Cold Start + Incremental + Stream + WAL)

- **`opencode-68417` Worktree Graph & Concurrency Breakdown:**
  - **Cold 25-Worktree Hydration (Off-Thread Parallel Wall Time):** `76.09 ms` total across all 25 worktrees (`75.69 ms` per-worktree `p99`), while main-thread dispatch blocked `libuv` for `<= 2.043 ms`.
  - **Incremental 25-Worktree Wave (1 Dirty File / Wave, Off-Thread Wall Time):** `7.16 ms` `p50` / `9.11 ms` `p99` for all 25 worktrees vs `220.38 ms` synchronous Legacy main-thread wave freeze.
  - **Isolated Stream & WAL Operations:** `pushStreamDelta` `1 us` `p50` / `33 us` `p99`; SQLite WAL task op `0.162 ms` `p50` / `5.683 ms` `p99`; `25/25` linked worktrees & `5/5` lossless streams.
- **`openbot-23031` Stream Coalescing & Push Latency Breakdown:**
  - **IPC Dispatch Compression:** `1280` raw main-to-renderer dispatches (`3913 Hz` peak sync rate) -> **`32` coalesced frame batches** (`97.5%` fewer IPC serializations, capped at `8 Hz <= 30 Hz`, `4/4` byte-exact transcripts).
  - **Per-Chunk Call Cost:** Legacy `324 us` `p99` (`0.324 ms`) vs `@ferrite/detox-ipc` `pushStreamDelta` **`1 us` `p50` / `28 us` `p99`**.
- **`openmausbot` Off-Thread SQLite WAL & Hash-Chained Ledger Breakdown:**
  - **Per-Operation Off-Thread Wall Time:** `appendLedgerEvent` `0.123 ms` `p50` / `0.563 ms` `p99`; `querySessionRoutine` (`O(delta)` SHA-256 verification) `0.083 ms` `p50` / `0.379 ms` `p99` vs Legacy synchronous checkpoint `11.2 ms` `p99` blocking `libuv` (`300/300` checks valid).
- **`cancel-race-100` Cancellation & Process-Tree Hygiene:** `0` late chunks after `cancelStream()`, `0` orphan child PIDs across `100` randomized seeds (`cancelStream` call `1 us` `p50` / `4032 us` `p99`).
