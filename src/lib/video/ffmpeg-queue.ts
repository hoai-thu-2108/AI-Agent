export type FFmpegJobOwner = "agent_06a" | "agent_06b" | "qc" | "dev_harness";

export type FFmpegJobStatus =
  | "queued"
  | "running"
  | "cancelling"
  | "cancelled"
  | "completed"
  | "failed";

export interface FFmpegProgressEvent {
  progress: number; // 0..1 from @ffmpeg/ffmpeg (may occasionally exceed 1 on some filters)
  time?: number; // microseconds
}

export interface FFmpegLogEvent {
  type: string;
  message: string;
}

export interface FFmpegEngineLike {
  load: (config: { coreURL: string; wasmURL: string }) => Promise<unknown>;
  writeFile: (path: string, data: Uint8Array | string) => Promise<unknown>;
  readFile: (path: string) => Promise<Uint8Array | string>;
  deleteFile: (path: string) => Promise<unknown>;
  exec: (args: string[]) => Promise<number>;
  terminate?: () => void;
  on?: {
    (event: "progress", cb: (e: FFmpegProgressEvent) => void): void;
    (event: "log", cb: (e: FFmpegLogEvent) => void): void;
  };
  off?: {
    (event: "progress", cb: (e: FFmpegProgressEvent) => void): void;
    (event: "log", cb: (e: FFmpegLogEvent) => void): void;
  };
}

export interface RenderStageProgress {
  jobId: string;
  stage: string;
  stageIndex: number;
  totalStages: number;
  stageProgress: number; // 0..1
  overallProgress: number; // 0..1 (estimated weighted progress)
  message: string;
  isEstimate: true;
}

export interface FFmpegJobContext {
  jobId: string;
  owner: FFmpegJobOwner;
  ffmpeg: FFmpegEngineLike;
  isCancelled: () => boolean;
  throwIfCancelled: () => void;
  /** Prefix MEMFS filenames by jobId so concurrent/recovered jobs never collide */
  scopedPath: (name: string) => string;
  /** Register a MEMFS file to be guaranteed-deleted in finally{} before lock release */
  trackTempFile: (scopedName: string) => void;
  /** Subscribe to FFmpeg native progress events for this active job only */
  setProgressHandler: (cb: ((e: FFmpegProgressEvent) => void) | null) => void;
  /** Subscribe to FFmpeg native log events for this active job only */
  setLogHandler: (cb: ((e: FFmpegLogEvent) => void) | null) => void;
}

export class FFmpegJobCancelledError extends Error {
  readonly jobId: string;
  constructor(jobId: string, message = "Đã hủy tác vụ xử lý video.") {
    super(message);
    this.name = "FFmpegJobCancelledError";
    this.jobId = jobId;
  }
}

export type FFmpegEngineFactory = () => Promise<FFmpegEngineLike>;

interface InternalQueueItem<T> {
  jobId: string;
  owner: FFmpegJobOwner;
  label: string;
  status: FFmpegJobStatus;
  run: (ctx: FFmpegJobContext) => Promise<T>;
  resolve: (value: T) => void;
  reject: (err: unknown) => void;
}

const DEFAULT_CORE_BASE_URL = "https://unpkg.com/@ffmpeg/core@0.12.6/dist/umd";

async function defaultCreateFFmpegEngine(): Promise<FFmpegEngineLike> {
  const { FFmpeg } = await import("@ffmpeg/ffmpeg");
  const { toBlobURL } = await import("@ffmpeg/util");
  const ffmpeg = new FFmpeg();
  await ffmpeg.load({
    coreURL: await toBlobURL(
      `${DEFAULT_CORE_BASE_URL}/ffmpeg-core.js`,
      "text/javascript"
    ),
    wasmURL: await toBlobURL(
      `${DEFAULT_CORE_BASE_URL}/ffmpeg-core.wasm`,
      "application/wasm"
    ),
  });
  return ffmpeg as unknown as FFmpegEngineLike;
}

/**
 * Shared singleton FFmpeg.wasm job queue (Agent 06A + Agent 06B + QC).
 * Guarantees:
 * - Full-lifecycle exclusive lock: writeFile -> exec -> readFile -> finally cleanup.
 * - Cancelling a QUEUED job removes only that job; NEVER terminates the running job.
 * - Cancelling a RUNNING job terminates the WASM worker, resets the singleton,
 *   and waits for clean reset BEFORE granting the lock to the next queued job.
 */
export class FFmpegJobQueue {
  private factory: FFmpegEngineFactory;
  private enginePromise: Promise<FFmpegEngineLike> | null = null;
  private engineInstance: FFmpegEngineLike | null = null;
  private queue: Array<InternalQueueItem<unknown>> = [];
  private activeJob: InternalQueueItem<unknown> | null = null;
  private jobCounter = 0;
  private resetting = false;

  private activeProgressHandler: ((e: FFmpegProgressEvent) => void) | null = null;
  private activeLogHandler: ((e: FFmpegLogEvent) => void) | null = null;
  private attachedEngine: FFmpegEngineLike | null = null;

  constructor(factory: FFmpegEngineFactory = defaultCreateFFmpegEngine) {
    this.factory = factory;
  }

  private readonly boundOnProgress = (e: FFmpegProgressEvent) => {
    this.activeProgressHandler?.(e);
  };

  private readonly boundOnLog = (e: FFmpegLogEvent) => {
    this.activeLogHandler?.(e);
  };

  private async getOrCreateEngine(): Promise<FFmpegEngineLike> {
    if (!this.enginePromise) {
      this.enginePromise = this.factory()
        .then((inst) => {
          this.engineInstance = inst;
          this.attachListeners(inst);
          return inst;
        })
        .catch((err) => {
          this.enginePromise = null;
          this.engineInstance = null;
          throw err;
        });
    }
    return this.enginePromise;
  }

  private attachListeners(inst: FFmpegEngineLike) {
    if (this.attachedEngine === inst) return;
    if (this.attachedEngine?.off) {
      this.attachedEngine.off("progress", this.boundOnProgress);
      this.attachedEngine.off("log", this.boundOnLog);
    }
    if (inst.on) {
      inst.on("progress", this.boundOnProgress);
      inst.on("log", this.boundOnLog);
    }
    this.attachedEngine = inst;
  }

  private async resetWorkerAfterTerminate(): Promise<void> {
    this.resetting = true;
    try {
      const inst = this.engineInstance;
      this.activeProgressHandler = null;
      this.activeLogHandler = null;
      if (inst?.off) {
        try {
          inst.off("progress", this.boundOnProgress);
          inst.off("log", this.boundOnLog);
        } catch {
          // ignore listener detach failure on terminated worker
        }
      }
      if (inst?.terminate) {
        try {
          inst.terminate();
        } catch {
          // ignore if worker already terminated
        }
      }
      this.attachedEngine = null;
      this.engineInstance = null;
      this.enginePromise = null;
      // Yield a microtask + macrotask tick so worker termination settles cleanly
      await new Promise((r) => setTimeout(r, 15));
    } finally {
      this.resetting = false;
    }
  }

  /**
   * Enqueue a job with exclusive full-lifecycle lock on the shared FFmpeg singleton.
   */
  enqueue<T>(params: {
    owner: FFmpegJobOwner;
    label: string;
    run: (ctx: FFmpegJobContext) => Promise<T>;
  }): { jobId: string; promise: Promise<T>; cancel: () => Promise<boolean> } {
    const jobId = `ffjob_${++this.jobCounter}_${Date.now().toString(36)}`;
    let resolveFn!: (v: T) => void;
    let rejectFn!: (err: unknown) => void;
    const promise = new Promise<T>((resolve, reject) => {
      resolveFn = resolve;
      rejectFn = reject;
    });

    const item: InternalQueueItem<T> = {
      jobId,
      owner: params.owner,
      label: params.label,
      status: "queued",
      run: params.run,
      resolve: resolveFn,
      reject: rejectFn,
    };

    this.queue.push(item as InternalQueueItem<unknown>);
    void this.drain();

    return {
      jobId,
      promise,
      cancel: () => this.cancelJob(jobId),
    };
  }

  /**
   * Cancel a specific job by jobId:
   * - If QUEUED: removes only that job from queue, leaving any running job untouched.
   * - If RUNNING: terminates the worker and waits for clean reset before draining next job.
   */
  async cancelJob(jobId: string): Promise<boolean> {
    const qIdx = this.queue.findIndex((j) => j.jobId === jobId);
    if (qIdx !== -1) {
      const [removed] = this.queue.splice(qIdx, 1);
      removed.status = "cancelled";
      removed.reject(new FFmpegJobCancelledError(jobId));
      return true;
    }

    if (this.activeJob && this.activeJob.jobId === jobId) {
      if (
        this.activeJob.status === "cancelling" ||
        this.activeJob.status === "cancelled"
      ) {
        return true;
      }
      this.activeJob.status = "cancelling";
      // Terminate running WASM worker immediately; drain() will finish reset before starting next job
      if (this.engineInstance?.terminate) {
        try {
          this.engineInstance.terminate();
        } catch {
          // ignore
        }
      }
      return true;
    }

    return false;
  }

  getSnapshot(): {
    activeJob: { jobId: string; owner: FFmpegJobOwner; label: string; status: FFmpegJobStatus } | null;
    queuedJobs: Array<{ jobId: string; owner: FFmpegJobOwner; label: string; status: FFmpegJobStatus }>;
    resetting: boolean;
  } {
    return {
      activeJob: this.activeJob
        ? {
            jobId: this.activeJob.jobId,
            owner: this.activeJob.owner,
            label: this.activeJob.label,
            status: this.activeJob.status,
          }
        : null,
      queuedJobs: this.queue.map((j) => ({
        jobId: j.jobId,
        owner: j.owner,
        label: j.label,
        status: j.status,
      })),
      resetting: this.resetting,
    };
  }

  private async drain(): Promise<void> {
    if (this.activeJob || this.resetting) return;
    const next = this.queue.shift();
    if (!next) return;

    this.activeJob = next;
    next.status = "running";

    const trackedTempFiles = new Set<string>();
    let needsReset = false;
    let engine: FFmpegEngineLike | null = null;

    const isCancelled = () =>
      next.status === "cancelling" || next.status === "cancelled";

    const throwIfCancelled = () => {
      if (isCancelled()) {
        throw new FFmpegJobCancelledError(next.jobId);
      }
    };

    let outcome:
      | { kind: "resolved"; value: unknown }
      | { kind: "rejected"; error: unknown }
      | null = null;

    try {
      throwIfCancelled();
      engine = await this.getOrCreateEngine();
      throwIfCancelled();

      const ctx: FFmpegJobContext = {
        jobId: next.jobId,
        owner: next.owner,
        ffmpeg: engine,
        isCancelled,
        throwIfCancelled,
        scopedPath: (name: string) => `${next.jobId}_${name}`,
        trackTempFile: (scopedName: string) => {
          trackedTempFiles.add(scopedName);
        },
        setProgressHandler: (cb) => {
          this.activeProgressHandler = cb;
        },
        setLogHandler: (cb) => {
          this.activeLogHandler = cb;
        },
      };

      const result = await next.run(ctx);
      if (isCancelled()) {
        needsReset = true;
        next.status = "cancelled";
        outcome = { kind: "rejected", error: new FFmpegJobCancelledError(next.jobId) };
      } else {
        next.status = "completed";
        outcome = { kind: "resolved", value: result };
      }
    } catch (err) {
      if (isCancelled() || err instanceof FFmpegJobCancelledError) {
        needsReset = true;
        next.status = "cancelled";
        outcome = {
          kind: "rejected",
          error:
            err instanceof FFmpegJobCancelledError
              ? err
              : new FFmpegJobCancelledError(next.jobId),
        };
      } else {
        next.status = "failed";
        // If WASM aborted or crashed unexpectedly, recycle worker cleanly for next job
        const msg = err instanceof Error ? err.message : String(err);
        if (/abort|wasm|memory|terminated|worker/i.test(msg)) {
          needsReset = true;
        }
        outcome = { kind: "rejected", error: err };
      }
    } finally {
      this.activeProgressHandler = null;
      this.activeLogHandler = null;

      // Full-lifecycle cleanup BEFORE resolving caller promise and BEFORE releasing lock!
      if (!needsReset && engine) {
        for (const f of trackedTempFiles) {
          await engine.deleteFile(f).catch(() => {});
        }
      }

      if (needsReset) {
        await this.resetWorkerAfterTerminate();
      }

      this.activeJob = null;

      if (outcome?.kind === "resolved") {
        next.resolve(outcome.value);
      } else if (outcome?.kind === "rejected") {
        next.reject(outcome.error);
      }

      if (this.queue.length > 0) {
        void this.drain();
      }
    }
  }
}

export const sharedFFmpegQueue = new FFmpegJobQueue();

