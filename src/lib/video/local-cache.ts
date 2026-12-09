import type { ExportAspectRatio } from "@/types/agent";

// ============================================================================
// REN01 — Fast Local Proxy Preview (360p / 15fps / ultrafast, strictly local)
// ============================================================================

export const PROXY_PREVIEW_SPEC = {
  width916: 360,
  height916: 640,
  fps: 15,
  crf: "30",
  preset: "ultrafast",
} as const;

export interface ProxyDimensions {
  width: number;
  height: number;
  fps: number;
  crf: string;
}

export interface ProxyRenderConfig extends ProxyDimensions {
  preset: typeof PROXY_PREVIEW_SPEC.preset;
  localOnly: true;
  aspectRatio: ExportAspectRatio;
}

const PROXY_DIMENSIONS_BY_ASPECT: Record<
  ExportAspectRatio,
  { width: number; height: number }
> = {
  "9:16": { width: 360, height: 640 },
  "4:5": { width: 360, height: 450 },
  "1:1": { width: 360, height: 360 },
  "16:9": { width: 640, height: 360 },
};

/**
 * Resolve even-integer low-res proxy dimensions, fps, and CRF for a target aspect ratio.
 * Proxy previews are strictly local-only (never uploaded to R2).
 */
export function resolveProxyDimensions(
  aspectRatio: ExportAspectRatio = "9:16",
): ProxyDimensions {
  const dims =
    PROXY_DIMENSIONS_BY_ASPECT[aspectRatio] ?? PROXY_DIMENSIONS_BY_ASPECT["9:16"];
  return {
    width: dims.width,
    height: dims.height,
    fps: PROXY_PREVIEW_SPEC.fps,
    crf: PROXY_PREVIEW_SPEC.crf,
  };
}

/**
 * Full proxy render configuration for local preview renders (0 R2 upload).
 */
export function resolveProxyRenderConfig(
  aspectRatio: ExportAspectRatio = "9:16",
): ProxyRenderConfig {
  return {
    ...resolveProxyDimensions(aspectRatio),
    preset: PROXY_PREVIEW_SPEC.preset,
    localOnly: true,
    aspectRatio,
  };
}

// ============================================================================
// REN02 — Local IndexedDB Asset & Normalized-Scene Cache (LRU + 7-day TTL)
// ============================================================================

export const LOCAL_CACHE_MAX_BYTES = 250 * 1024 * 1024;
export const LOCAL_CACHE_DEFAULT_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const DEFAULT_FFMPEG_CORE_VERSION = "@ffmpeg/core@0.12.6";

export type LocalCacheEntryKind = "raw_asset" | "norm_scene";

export interface LocalCacheEntryMeta {
  key: string;
  byteLength: number;
  createdAt: number;
  lastAccessedAt: number;
  expiresAt: number;
  kind: LocalCacheEntryKind;
}

export interface LocalCacheStats {
  entryCount: number;
  totalBytes: number;
  maxBytes: number;
  backend: "indexeddb" | "memory";
}

export interface LocalCacheSetResult {
  stored: boolean;
  evictedKeys: string[];
}

export interface LocalMediaCacheOptions {
  maxBytes?: number;
  ttlMs?: number;
  dbName?: string;
  storeName?: string;
  forceMemory?: boolean;
}

interface StoredCacheRecord extends LocalCacheEntryMeta {
  data: Uint8Array;
}

const DEFAULT_DB_NAME = "ai_fashion_studio_local_cache_v1";
const DEFAULT_STORE_NAME = "entries";
const META_STORE_NAME = "entries_meta";
const DB_VERSION = 1;

function canonicalJsonStringify(value: unknown): string {
  if (value === null || typeof value === "boolean" || typeof value === "string") {
    return JSON.stringify(value);
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? JSON.stringify(value) : "null";
  }
  if (Array.isArray(value)) {
    const items = value.map((item) =>
      item === undefined || typeof item === "function" || typeof item === "symbol"
        ? "null"
        : canonicalJsonStringify(item),
    );
    return `[${items.join(",")}]`;
  }
  if (typeof value === "object") {
    const maybeToJson = value as { toJSON?: unknown };
    if (typeof maybeToJson.toJSON === "function") {
      return canonicalJsonStringify((maybeToJson as { toJSON: () => unknown }).toJSON());
    }
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    const parts: string[] = [];
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const v = record[k];
      if (v === undefined || typeof v === "function" || typeof v === "symbol") {
        continue;
      }
      parts.push(`${JSON.stringify(k)}:${canonicalJsonStringify(v)}`);
    }
    return `{${parts.join(",")}}`;
  }
  return "null";
}

function encodeUtf8(str: string): Uint8Array {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(str);
  }
  const out: number[] = [];
  for (let i = 0; i < str.length; i++) {
    let cp = str.charCodeAt(i);
    if (cp < 0x80) {
      out.push(cp);
    } else if (cp < 0x800) {
      out.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    } else if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < str.length) {
      const low = str.charCodeAt(++i);
      cp = 0x10000 + ((cp - 0xd800) << 10) + (low - 0xdc00);
      out.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f),
      );
    } else {
      out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    }
  }
  return new Uint8Array(out);
}

function fnv1a32(bytes: Uint8Array, seed = 0x811c9dc5): number {
  let hash = seed >>> 0;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/**
 * Compute a deterministic dual-32-bit FNV-1a hex key over canonical sorted-keys JSON.
 * Pure JS: works identically in Browser and Node runtimes.
 */
export function computeSceneCacheKey(params: {
  url: string;
  edlFingerprint: Record<string, unknown>;
  coreVersion?: string;
}): string {
  const canonicalPayload = canonicalJsonStringify({
    url: params.url,
    edlFingerprint: params.edlFingerprint,
    coreVersion: params.coreVersion ?? DEFAULT_FFMPEG_CORE_VERSION,
  });
  const h1 = fnv1a32(encodeUtf8(canonicalPayload), 0x811c9dc5);
  const h2 = fnv1a32(encodeUtf8(`ren02:${canonicalPayload}`), 0x9e3779b9);
  return `${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`;
}

function cloneBytes(data: Uint8Array | ArrayBuffer): Uint8Array {
  if (data instanceof Uint8Array) {
    return data.slice();
  }
  return new Uint8Array(data.slice(0));
}

function toEntryMeta(record: LocalCacheEntryMeta): LocalCacheEntryMeta {
  return {
    key: record.key,
    byteLength: record.byteLength,
    createdAt: record.createdAt,
    lastAccessedAt: record.lastAccessedAt,
    expiresAt: record.expiresAt,
    kind: record.kind,
  };
}

function compareLruOrder(a: LocalCacheEntryMeta, b: LocalCacheEntryMeta): number {
  if (a.lastAccessedAt !== b.lastAccessedAt) {
    return a.lastAccessedAt - b.lastAccessedAt;
  }
  if (a.createdAt !== b.createdAt) {
    return a.createdAt - b.createdAt;
  }
  return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
}

function idbReqToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

function idbTxDone(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
  });
}

/**
 * Local media cache backed by IndexedDB in browser environments with an automatic
 * in-memory LRU+TTL fallback when IndexedDB is unavailable or blocked.
 */
export class LocalMediaCacheStore {
  readonly maxBytes: number;
  readonly ttlMs: number;
  readonly dbName: string;
  readonly storeName: string;

  private readonly forceMemory: boolean;
  private readonly memoryStore = new Map<string, StoredCacheRecord>();
  private dbPromise: Promise<IDBDatabase | null> | null = null;
  private idbUnavailable = false;
  private opQueue: Promise<unknown> = Promise.resolve();

  constructor(options: LocalMediaCacheOptions = {}) {
    this.maxBytes = Math.max(0, options.maxBytes ?? LOCAL_CACHE_MAX_BYTES);
    this.ttlMs = Math.max(0, options.ttlMs ?? LOCAL_CACHE_DEFAULT_TTL_MS);
    this.dbName = options.dbName ?? DEFAULT_DB_NAME;
    this.storeName = options.storeName ?? DEFAULT_STORE_NAME;
    this.forceMemory = Boolean(options.forceMemory);
  }

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.opQueue.then(fn, fn);
    this.opQueue = run.catch(() => undefined);
    return run;
  }

  private async getDb(): Promise<IDBDatabase | null> {
    if (this.forceMemory || this.idbUnavailable || typeof indexedDB === "undefined") {
      this.idbUnavailable = true;
      return null;
    }
    if (!this.dbPromise) {
      this.dbPromise = new Promise<IDBDatabase | null>((resolve) => {
        try {
          const request = indexedDB.open(this.dbName, DB_VERSION);
          request.onupgradeneeded = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains(this.storeName)) {
              db.createObjectStore(this.storeName, { keyPath: "key" });
            }
            if (!db.objectStoreNames.contains(META_STORE_NAME)) {
              db.createObjectStore(META_STORE_NAME, { keyPath: "key" });
            }
          };
          request.onsuccess = () => {
            const db = request.result;
            db.onversionchange = () => {
              db.close();
              this.dbPromise = null;
            };
            resolve(db);
          };
          request.onerror = () => {
            this.idbUnavailable = true;
            this.dbPromise = null;
            resolve(null);
          };
          request.onblocked = () => {
            this.idbUnavailable = true;
            this.dbPromise = null;
            resolve(null);
          };
        } catch {
          this.idbUnavailable = true;
          this.dbPromise = null;
          resolve(null);
        }
      });
    }
    return this.dbPromise;
  }

  private getFromMemory(key: string, nowMs: number): Uint8Array | null {
    const entry = this.memoryStore.get(key);
    if (!entry) {
      return null;
    }
    if (entry.expiresAt <= nowMs) {
      this.memoryStore.delete(key);
      return null;
    }
    entry.lastAccessedAt = nowMs;
    return entry.data.slice();
  }

  private setInMemory(
    key: string,
    data: Uint8Array,
    kind: LocalCacheEntryKind,
    nowMs: number,
  ): LocalCacheSetResult {
    const byteLength = data.byteLength;
    if (byteLength > this.maxBytes) {
      return { stored: false, evictedKeys: [] };
    }

    const evictedKeys: string[] = [];
    const activeCandidates: LocalCacheEntryMeta[] = [];
    let totalBytes = 0;

    for (const [entryKey, entry] of this.memoryStore.entries()) {
      if (entryKey === key) {
        this.memoryStore.delete(entryKey);
        continue;
      }
      if (entry.expiresAt <= nowMs) {
        this.memoryStore.delete(entryKey);
        evictedKeys.push(entryKey);
        continue;
      }
      totalBytes += entry.byteLength;
      activeCandidates.push(toEntryMeta(entry));
    }

    if (totalBytes + byteLength > this.maxBytes) {
      activeCandidates.sort(compareLruOrder);
      for (let i = 0; i < activeCandidates.length; i++) {
        if (totalBytes + byteLength <= this.maxBytes) {
          break;
        }
        const victim = activeCandidates[i];
        this.memoryStore.delete(victim.key);
        totalBytes -= victim.byteLength;
        evictedKeys.push(victim.key);
      }
    }

    this.memoryStore.set(key, {
      key,
      byteLength,
      createdAt: nowMs,
      lastAccessedAt: nowMs,
      expiresAt: nowMs + this.ttlMs,
      kind,
      data: data.slice(),
    });

    return { stored: true, evictedKeys };
  }

  private getMemoryStats(nowMs: number): LocalCacheStats {
    let totalBytes = 0;
    let entryCount = 0;
    for (const [entryKey, entry] of this.memoryStore.entries()) {
      if (entry.expiresAt <= nowMs) {
        this.memoryStore.delete(entryKey);
        continue;
      }
      entryCount += 1;
      totalBytes += entry.byteLength;
    }
    return {
      entryCount,
      totalBytes,
      maxBytes: this.maxBytes,
      backend: "memory",
    };
  }

  async get(key: string, nowMs: number = Date.now()): Promise<Uint8Array | null> {
    return this.enqueue(async () => {
      const db = await this.getDb();
      if (!db) {
        return this.getFromMemory(key, nowMs);
      }
      try {
        const hasMeta = db.objectStoreNames.contains(META_STORE_NAME);
        const storeNames = hasMeta ? [this.storeName, META_STORE_NAME] : [this.storeName];
        const tx = db.transaction(storeNames, "readwrite");
        const entryStore = tx.objectStore(this.storeName);
        const record = (await idbReqToPromise(
          entryStore.get(key) as IDBRequest<StoredCacheRecord | undefined>,
        )) as StoredCacheRecord | undefined;

        if (!record) {
          await idbTxDone(tx);
          return null;
        }

        if (record.expiresAt <= nowMs) {
          entryStore.delete(key);
          if (hasMeta) {
            tx.objectStore(META_STORE_NAME).delete(key);
          }
          await idbTxDone(tx);
          return null;
        }

        record.lastAccessedAt = nowMs;
        const output = cloneBytes(record.data);
        if (hasMeta) {
          tx.objectStore(META_STORE_NAME).put(toEntryMeta(record));
        } else {
          entryStore.put({ ...record, data: output.slice() });
        }
        await idbTxDone(tx);
        return output;
      } catch {
        this.idbUnavailable = true;
        this.dbPromise = null;
        return this.getFromMemory(key, nowMs);
      }
    });
  }

  async set(
    key: string,
    data: Uint8Array,
    kind: LocalCacheEntryKind = "norm_scene",
    nowMs: number = Date.now(),
  ): Promise<LocalCacheSetResult> {
    return this.enqueue(async () => {
      const byteLength = data.byteLength;
      if (byteLength > this.maxBytes) {
        return { stored: false, evictedKeys: [] };
      }

      const db = await this.getDb();
      if (!db) {
        return this.setInMemory(key, data, kind, nowMs);
      }

      try {
        const hasMeta = db.objectStoreNames.contains(META_STORE_NAME);
        const storeNames = hasMeta ? [this.storeName, META_STORE_NAME] : [this.storeName];
        const tx = db.transaction(storeNames, "readwrite");
        const entryStore = tx.objectStore(this.storeName);
        const metaStore = hasMeta ? tx.objectStore(META_STORE_NAME) : null;

        let metas = metaStore
          ? ((await idbReqToPromise(
              metaStore.getAll() as IDBRequest<LocalCacheEntryMeta[]>,
            )) ?? [])
          : [];

        if (!metaStore || metas.length === 0) {
          const allEntries =
            ((await idbReqToPromise(
              entryStore.getAll() as IDBRequest<StoredCacheRecord[]>,
            )) ?? []) as StoredCacheRecord[];
          metas = allEntries.map(toEntryMeta);
        }

        const evictedKeys: string[] = [];
        const activeCandidates: LocalCacheEntryMeta[] = [];
        let totalBytes = 0;

        for (let i = 0; i < metas.length; i++) {
          const meta = metas[i];
          if (meta.key === key) {
            continue;
          }
          if (meta.expiresAt <= nowMs) {
            entryStore.delete(meta.key);
            if (metaStore) {
              metaStore.delete(meta.key);
            }
            evictedKeys.push(meta.key);
            continue;
          }
          totalBytes += meta.byteLength;
          activeCandidates.push(meta);
        }

        if (totalBytes + byteLength > this.maxBytes) {
          activeCandidates.sort(compareLruOrder);
          for (let i = 0; i < activeCandidates.length; i++) {
            if (totalBytes + byteLength <= this.maxBytes) {
              break;
            }
            const victim = activeCandidates[i];
            entryStore.delete(victim.key);
            if (metaStore) {
              metaStore.delete(victim.key);
            }
            totalBytes -= victim.byteLength;
            evictedKeys.push(victim.key);
          }
        }

        const newMeta: LocalCacheEntryMeta = {
          key,
          byteLength,
          createdAt: nowMs,
          lastAccessedAt: nowMs,
          expiresAt: nowMs + this.ttlMs,
          kind,
        };
        const record: StoredCacheRecord = {
          ...newMeta,
          data: data.slice(),
        };

        entryStore.put(record);
        if (metaStore) {
          metaStore.put(newMeta);
        }

        await idbTxDone(tx);
        return { stored: true, evictedKeys };
      } catch {
        this.idbUnavailable = true;
        this.dbPromise = null;
        return this.setInMemory(key, data, kind, nowMs);
      }
    });
  }

  async delete(key: string): Promise<void> {
    return this.enqueue(async () => {
      const db = await this.getDb();
      if (!db) {
        this.memoryStore.delete(key);
        return;
      }
      try {
        const hasMeta = db.objectStoreNames.contains(META_STORE_NAME);
        const storeNames = hasMeta ? [this.storeName, META_STORE_NAME] : [this.storeName];
        const tx = db.transaction(storeNames, "readwrite");
        tx.objectStore(this.storeName).delete(key);
        if (hasMeta) {
          tx.objectStore(META_STORE_NAME).delete(key);
        }
        await idbTxDone(tx);
      } catch {
        this.idbUnavailable = true;
        this.dbPromise = null;
        this.memoryStore.delete(key);
      }
    });
  }

  async clear(): Promise<void> {
    return this.enqueue(async () => {
      const db = await this.getDb();
      if (!db) {
        this.memoryStore.clear();
        return;
      }
      try {
        const hasMeta = db.objectStoreNames.contains(META_STORE_NAME);
        const storeNames = hasMeta ? [this.storeName, META_STORE_NAME] : [this.storeName];
        const tx = db.transaction(storeNames, "readwrite");
        tx.objectStore(this.storeName).clear();
        if (hasMeta) {
          tx.objectStore(META_STORE_NAME).clear();
        }
        await idbTxDone(tx);
      } catch {
        this.idbUnavailable = true;
        this.dbPromise = null;
        this.memoryStore.clear();
      }
    });
  }

  async getStats(nowMs: number = Date.now()): Promise<LocalCacheStats> {
    return this.enqueue(async () => {
      const db = await this.getDb();
      if (!db) {
        return this.getMemoryStats(nowMs);
      }
      try {
        const hasMeta = db.objectStoreNames.contains(META_STORE_NAME);
        const storeNames = hasMeta ? [this.storeName, META_STORE_NAME] : [this.storeName];
        const tx = db.transaction(storeNames, "readwrite");
        const entryStore = tx.objectStore(this.storeName);
        const metaStore = hasMeta ? tx.objectStore(META_STORE_NAME) : null;

        let metas = metaStore
          ? ((await idbReqToPromise(
              metaStore.getAll() as IDBRequest<LocalCacheEntryMeta[]>,
            )) ?? [])
          : [];

        if (!metaStore || metas.length === 0) {
          const allEntries =
            ((await idbReqToPromise(
              entryStore.getAll() as IDBRequest<StoredCacheRecord[]>,
            )) ?? []) as StoredCacheRecord[];
          metas = allEntries.map(toEntryMeta);
        }

        let entryCount = 0;
        let totalBytes = 0;
        for (let i = 0; i < metas.length; i++) {
          const meta = metas[i];
          if (meta.expiresAt <= nowMs) {
            entryStore.delete(meta.key);
            if (metaStore) {
              metaStore.delete(meta.key);
            }
            continue;
          }
          entryCount += 1;
          totalBytes += meta.byteLength;
        }

        await idbTxDone(tx);
        return {
          entryCount,
          totalBytes,
          maxBytes: this.maxBytes,
          backend: "indexeddb",
        };
      } catch {
        this.idbUnavailable = true;
        this.dbPromise = null;
        return this.getMemoryStats(nowMs);
      }
    });
  }
}

export const localMediaCache = new LocalMediaCacheStore();
