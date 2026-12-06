# `@ferrite/detox-ipc` — Measured Benchmark & Bug-Reproduction Receipt

- **Timestamp (UTC):** `2026-12-06T15:37:56.890Z`
- **Platform / Runtime:** `win32-x64` | Node `v22.22.3` | Logical Cores: `32`
- **Quiet-CPU Gate:** `PASS` (System CPU `12.1%`, waited `1821 ms`)

## Summary Comparison Table

| Preset | Target Issue / Workload | Legacy Baseline Stall | `@ferrite/detox-ipc` `p50` | `@ferrite/detox-ipc` `p95` | `@ferrite/detox-ipc` `p99` | Renderer Max Hz | Gate |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | :---: |
| `opencode-68417` | `anomalyco/opencode#68417` (25 worktrees + 5x 100 tok/s) | `2059.1 ms` | `0.003 ms` (`3 us`) | `0.960 ms` (`960 us`) | **`7.194 ms`** (`7194 us`) | `22 Hz` | **PASS** |
| `openbot-23031` | `nightly-labs/openbot#23031` (4x multi-code-block bursts) | `24.4 ms` (`10656 Hz`) | `0.000 ms` (`0 us`) | `0.002 ms` (`2 us`) | **`0.003 ms`** (`3 us`) | `16 Hz` | **PASS** |
| `openmausbot` | `milind-soni/OpenMausBot` (900 events + 300 routine checks) | `3222.1 ms` total (`16.30 ms`/tick) | `0.061 ms` (`61 us`) | `0.139 ms` (`139 us`) | **`0.236 ms`** (`236 us`) | `N/A (WAL)` | **PASS** |
| `cancel-race-100` | 100-Seed Stream + Worker Cancellation Fuzz | Race-prone late chunks | `0` late chunks | `0` orphan PIDs | **`0.005 ms`** (`5 us`) | `100/100 rejected` | **PASS** |

## Structured Invariant Proofs

- **Worktree & Stream Isolation (`opencode-68417`):** Verified `25/25` linked git worktrees off-thread with `286.2x` tail-latency improvement and `5/5` lossless concurrent streams.
- **Renderer Backpressure Valve (`openbot-23031`):** Compressed `1040` raw fenced-code chunks into `64` batches (`93.8%` IPC traffic reduction), capping UI updates at `16 Hz` (`<= 30 Hz`) with `4/4` byte-exact transcripts.
- **Hash-Chained WAL Routine Ledger (`openmausbot`):** Verified `300` incremental SHA-256 routine checks off `libuv` (`chainValid: true`).
- **Deterministic Cancellation (`cancel-race-100`):** `0` late chunks after `cancelStream()`, `0` orphan child processes across `100` randomized seeds.
