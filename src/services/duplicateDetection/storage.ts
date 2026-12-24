import AsyncStorage from '@react-native-async-storage/async-storage';
import type {
  CachedFileHashEntry,
  DuplicateCopy,
  DuplicateGroup,
  DuplicateScanResult,
} from './types';

export const DUPLICATE_HASH_CACHE_KEY = '@reelflow/duplicate_hash_cache_v1';
export const DUPLICATE_SCAN_CACHE_KEY = '@reelflow/duplicate_scan_cache_v1';
const MAX_HASH_CACHE_ENTRIES = 5000;

/**
 * Calculates accurate recoverable storage for a group of identical copies.
 * Example: 3 identical 10 MB copies => retaining 1 copy leaves 20 MB recoverable.
 * Never counts the retained copy.
 */
export function calculateGroupRecoverableBytes(copies: DuplicateCopy[]): number {
  if (copies.length <= 1) return 0;
  // Sort ascending isn't required since exact duplicates share identical size,
  // but summing all copies minus the single retained copy handles edge cases safely.
  let total = 0;
  let retained = 0;
  for (let i = 0; i < copies.length; i += 1) {
    const s = Math.max(0, Number.isFinite(copies[i].size) ? copies[i].size : 0);
    total += s;
    if (i === 0) retained = s;
  }
  return Math.max(0, total - retained);
}

/**
 * Calculates recoverable bytes for the exact set of copies a user selected to delete.
 * Ensures the retained copy (copies not in selectedIds) is never counted.
 */
export function calculateSelectedSavingsBytes(
  groups: DuplicateGroup[],
  selectedCopyIds: ReadonlySet<string>
): number {
  let savings = 0;
  for (const group of groups) {
    for (const copy of group.copies) {
      if (selectedCopyIds.has(copy.video.id)) {
        const s = Math.max(0, Number.isFinite(copy.size) ? copy.size : group.fileSize);
        savings += s;
      }
    }
  }
  return savings;
}

/**
 * Computes summary totals across duplicate groups.
 */
export function summarizeDuplicateGroups(groups: DuplicateGroup[]): {
  totalDuplicateFiles: number;
  totalPotentialSavingsBytes: number;
} {
  let totalDuplicateFiles = 0;
  let totalPotentialSavingsBytes = 0;
  for (const group of groups) {
    if (group.copies.length > 1) {
      totalDuplicateFiles += group.copies.length - 1;
      totalPotentialSavingsBytes += calculateGroupRecoverableBytes(group.copies);
    }
  }
  return { totalDuplicateFiles, totalPotentialSavingsBytes };
}

/**
 * Removes a deleted video ID from cached duplicate groups and drops any group that
 * no longer has at least 2 copies.
 */
export function removeVideoFromDuplicateGroups(
  groups: DuplicateGroup[],
  videoId: string
): DuplicateGroup[] {
  const next: DuplicateGroup[] = [];
  for (const group of groups) {
    const remainingCopies = group.copies.filter(
      (copy) => copy.video.id !== videoId && copy.video.uri !== videoId
    );
    if (remainingCopies.length >= 2) {
      next.push({
        ...group,
        copies: remainingCopies,
        potentialSavingsBytes: calculateGroupRecoverableBytes(remainingCopies),
      });
    }
  }
  return next;
}

export function formatBytes(bytes: number): string {
  const safe = Math.max(0, Number.isFinite(bytes) ? bytes : 0);
  if (safe < 1024) return `${Math.round(safe)} B`;
  const kb = safe / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(gb >= 10 ? 1 : 2)} GB`;
}

export function formatDurationMs(durationMs: number): string {
  if (!Number.isFinite(durationMs) || durationMs <= 0) return '—';
  const totalSeconds = Math.floor(durationMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  return `${minutes}:${pad(seconds)}`;
}

export function formatResolution(width: number, height: number): string {
  if (!width || !height || width <= 0 || height <= 0) return '—';
  return `${width}×${height}`;
}

export function isHashCacheEntryValid(
  entry: CachedFileHashEntry | undefined,
  size: number,
  lastModified: number
): boolean {
  if (!entry || !entry.hash) return false;
  if (entry.size !== size || size <= 0) return false;
  // Require matching lastModified when provider reports it (> 0)
  if (lastModified > 0 && entry.lastModified > 0 && entry.lastModified !== lastModified) {
    return false;
  }
  return true;
}

export function pruneHashCache(
  cache: Record<string, CachedFileHashEntry>
): Record<string, CachedFileHashEntry> {
  const entries = Object.entries(cache);
  if (entries.length <= MAX_HASH_CACHE_ENTRIES) {
    return cache;
  }
  entries.sort((a, b) => (b[1].cachedAt ?? 0) - (a[1].cachedAt ?? 0));
  const trimmed: Record<string, CachedFileHashEntry> = {};
  for (let i = 0; i < MAX_HASH_CACHE_ENTRIES; i += 1) {
    trimmed[entries[i][0]] = entries[i][1];
  }
  return trimmed;
}

export const DuplicateCacheStorage = {
  async loadHashCache(): Promise<Record<string, CachedFileHashEntry>> {
    try {
      const raw = await AsyncStorage.getItem(DUPLICATE_HASH_CACHE_KEY);
      if (!raw) return {};
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
      const valid: Record<string, CachedFileHashEntry> = {};
      for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
        if (!value || typeof value !== 'object') continue;
        const entry = value as Partial<CachedFileHashEntry>;
        if (
          typeof entry.uri === 'string' &&
          typeof entry.hash === 'string' &&
          entry.hash.length === 64 &&
          typeof entry.size === 'number' &&
          entry.size > 0
        ) {
          valid[key] = {
            uri: entry.uri,
            hash: entry.hash,
            size: entry.size,
            lastModified:
              typeof entry.lastModified === 'number' ? entry.lastModified : 0,
            cachedAt: typeof entry.cachedAt === 'number' ? entry.cachedAt : 0,
          };
        }
      }
      return valid;
    } catch {
      return {};
    }
  },

  async saveHashCache(cache: Record<string, CachedFileHashEntry>): Promise<void> {
    try {
      const pruned = pruneHashCache(cache);
      await AsyncStorage.setItem(DUPLICATE_HASH_CACHE_KEY, JSON.stringify(pruned));
    } catch {
      // Ignore transient storage errors gracefully
    }
  },

  async loadLastScan(folderUri: string): Promise<DuplicateScanResult | null> {
    try {
      const raw = await AsyncStorage.getItem(DUPLICATE_SCAN_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<DuplicateScanResult>;
      if (
        !parsed ||
        parsed.folderUri !== folderUri ||
        !Array.isArray(parsed.groups) ||
        parsed.cancelled
      ) {
        return null;
      }
      return {
        folderUri: parsed.folderUri,
        strategyId: 'exact-sha256',
        scannedAt: typeof parsed.scannedAt === 'number' ? parsed.scannedAt : Date.now(),
        durationMs: typeof parsed.durationMs === 'number' ? parsed.durationMs : 0,
        totalVideosScanned:
          typeof parsed.totalVideosScanned === 'number' ? parsed.totalVideosScanned : 0,
        candidateFilesHashed:
          typeof parsed.candidateFilesHashed === 'number'
            ? parsed.candidateFilesHashed
            : 0,
        cacheHits: typeof parsed.cacheHits === 'number' ? parsed.cacheHits : 0,
        bytesHashed: typeof parsed.bytesHashed === 'number' ? parsed.bytesHashed : 0,
        inaccessibleCount:
          typeof parsed.inaccessibleCount === 'number' ? parsed.inaccessibleCount : 0,
        permissionErrorCount:
          typeof parsed.permissionErrorCount === 'number'
            ? parsed.permissionErrorCount
            : 0,
        cancelled: false,
        groups: parsed.groups,
        totalDuplicateFiles:
          typeof parsed.totalDuplicateFiles === 'number' ? parsed.totalDuplicateFiles : 0,
        totalPotentialSavingsBytes:
          typeof parsed.totalPotentialSavingsBytes === 'number'
            ? parsed.totalPotentialSavingsBytes
            : 0,
        updatedHashCache: {},
      };
    } catch {
      return null;
    }
  },

  async saveLastScan(result: DuplicateScanResult): Promise<void> {
    try {
      // Do not duplicate the entire hash cache inside the scan summary blob
      const toStore: DuplicateScanResult = {
        ...result,
        updatedHashCache: {},
      };
      await AsyncStorage.setItem(DUPLICATE_SCAN_CACHE_KEY, JSON.stringify(toStore));
    } catch {
      // Ignore transient storage errors gracefully
    }
  },

  async clearAll(): Promise<void> {
    try {
      await AsyncStorage.multiRemove([
        DUPLICATE_HASH_CACHE_KEY,
        DUPLICATE_SCAN_CACHE_KEY,
      ]);
    } catch {
      // Ignore errors
    }
  },
};
