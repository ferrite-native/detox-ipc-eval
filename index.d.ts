export interface DetoxInitOptions {
  /** Optional `FDX1.<payload>.<sig>` commercial license key. Omit when using a pre-stamped portal binary (auto-unlocks with zero JS key) or to run in 15-min / 10,000-batch evaluation mode. */
  licenseKey?: string;
  /** File path for SQLite WAL store, or `:memory:` (default) for ephemeral in-memory WAL queue. */
  dbPath?: string;
  /** Minimum inter-batch gap in milliseconds. Defaults to `34` (`<= 30 Hz` renderer backpressure valve). */
  coalesceMs?: number;
}

export interface EnqueueTaskInput {
  queueName?: string;
  kind: string;
  payloadJson: string;
  priority?: number;
}

export interface QueuedTask {
  id: number;
  queueName: string;
  kind: string;
  payloadJson: string;
  priority: number;
  state: 'pending' | 'claimed' | 'completed' | 'failed' | 'cancelled' | 'interrupted';
  workerId?: string;
  resultJson?: string;
  createdAtUs: number;
  claimedAtUs?: number;
  completedAtUs?: number;
}

export interface LedgerEntry {
  id: number;
  sessionId: string;
  seq: number;
  action: string;
  payloadJson: string;
  prevHash: string;
  entryHash: string;
  createdAtUs: number;
}

export interface RoutineSnapshot {
  sessionId: string;
  latestSeq: number;
  headHash: string;
  totalEvents: number;
  deltaEvents: LedgerEntry[];
  chainValid: boolean;
}

export interface CoalescedBatch {
  stream_id: string;
  batch_seq: number;
  last_seq: number;
  delta_count: number;
  text: string;
}

export interface WorkspaceGraphQuery {
  rootPath: string;
  query?: string;
  scanId?: string;
  mode?: 'embedded' | 'process';
  maxFiles?: number;
  maxResults?: number;
  simulateDelayMs?: number;
}

export interface WorktreeInfo {
  isGitRepo: boolean;
  isLinkedWorktree: boolean;
  branch?: string;
  headOid?: string;
  gitDir?: string;
}

export interface GraphSymbolHit {
  file: string;
  language: string;
  kind: string;
  symbol: string;
  line: number;
}

export interface WorkspaceGraphReceipt {
  rootIdentitySha256: string;
  worktree: WorktreeInfo;
  filesScanned: number;
  bytesScanned: number;
  symbolsIndexed: number;
  importsIndexed: number;
  truncatedByCap: boolean;
  cacheHits: number;
  elapsedUs: number;
  executionMode: string;
  workerPid?: number;
  matchedSymbols: GraphSymbolHit[];
  languageBreakdown: Record<string, number>;
}

export interface DetoxDiagnostics {
  p50_us: number;
  p95_us: number;
  p99_us: number;
  coalesced_hz_max: number;
  wal_queue_depth: number;
  rss_bytes: number;
  licensed_to: string | null;
  unlicensed_evaluation: boolean;
  embedded_binary_license: boolean;
  license_id: string | null;
  license_exp_unix: number | null;
  license_expired: boolean;
}

export declare class DetoxRuntime {
  static init(options?: DetoxInitOptions): DetoxRuntime;
  enqueueTask(input: EnqueueTaskInput): Promise<QueuedTask>;
  claimNextTask(queueName?: string, workerId?: string): Promise<QueuedTask | null>;
  completeTask(
    taskId: number,
    workerId: string,
    succeeded: boolean,
    resultJson?: string
  ): Promise<QueuedTask>;
  appendLedgerEvent(
    sessionId: string,
    action: string,
    payloadJson: string
  ): Promise<LedgerEntry>;
  querySessionRoutine(sessionId: string, sinceSeq?: number): Promise<RoutineSnapshot>;
  onCoalescedBatch(callback: (batch: CoalescedBatch) => void): void;
  pushStreamDelta(streamId: string, seq: number, delta: string): boolean;
  finishStream(streamId: string): boolean;
  cancelStream(streamId: string): boolean;
  cancelWorkspaceScan(scanId: string): boolean;
  queryWorkspaceGraph(options: WorkspaceGraphQuery): Promise<WorkspaceGraphReceipt>;
  diagnostics(): DetoxDiagnostics;
  resetMetrics(): void;
  shutdown(): void;
}

export type SupportedPlatform =
  | 'win32-x64'
  | 'darwin-arm64'
  | 'darwin-x64'
  | 'linux-x64'
  | 'linux-arm64';

export declare const supportedPlatforms: readonly SupportedPlatform[];
export declare function isSupportedPlatform(
  platform?: NodeJS.Platform | string,
  arch?: NodeJS.Architecture | string
): boolean;
export declare function runGraphWorkerStdio(): number;
export declare function isProcessAlive(pid: number): boolean;
export declare const addonPath: string | null;
