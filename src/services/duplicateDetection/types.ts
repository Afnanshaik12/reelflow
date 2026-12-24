import type { VideoItem } from '../../types/video';

export type DuplicateMatchKind = 'exact-sha256';

/**
 * Extensible strategy contract for duplicate detection engines.
 *
 * Today ReelFlow ships only `exact-sha256` (byte-identical content hashing).
 * Future engines (e.g. re-encoded compression matching, different-resolution
 * matching, or visual perceptual frame hashing) can implement this interface
 * without changing the UI, caching, storage math, or SAF cleanup pipeline.
 */
export interface DuplicateDetectionStrategy {
  readonly id: DuplicateMatchKind;
  readonly label: string;
  readonly description: string;
  run(
    videos: VideoItem[],
    context: DuplicateScanContext
  ): Promise<DuplicateScanResult>;
}

export interface DuplicateScanContext {
  folderUri: string;
  isCancelled: () => boolean;
  onProgress: (progress: DuplicateScanProgress) => void;
  hashProvider: DuplicateHashProvider;
  metadataProvider: DuplicateMetadataProvider;
  accessProvider: DuplicateAccessProvider;
  hashCache: Record<string, CachedFileHashEntry>;
}

export interface DuplicateHashResult {
  uri: string;
  status: 'ok' | 'cancelled' | 'missing' | 'permission_denied' | 'error';
  hash: string | null;
  bytesRead: number;
  error?: string | null;
}

export interface DuplicateMetadataResult {
  uri: string;
  width: number;
  height: number;
  durationMs: number;
  thumbnailUri: string | null;
}

export interface DuplicateAccessInfo {
  uri: string;
  status: 'available' | 'missing' | 'permission_denied' | 'unknown';
  size: number | null;
  lastModified: number;
  canDelete: boolean;
}

export type DuplicateHashProvider = (uri: string) => Promise<DuplicateHashResult>;
export type DuplicateMetadataProvider = (
  uri: string,
  cacheKey: string
) => Promise<DuplicateMetadataResult>;
export type DuplicateAccessProvider = (
  uris: string[]
) => Promise<Record<string, DuplicateAccessInfo>>;

export interface CachedFileHashEntry {
  uri: string;
  size: number;
  lastModified: number;
  hash: string;
  cachedAt: number;
}

export type DuplicateScanPhase =
  | 'idle'
  | 'sizing'
  | 'hashing'
  | 'metadata'
  | 'done'
  | 'cancelled'
  | 'error';

export interface DuplicateScanProgress {
  phase: DuplicateScanPhase;
  current: number;
  total: number;
  currentFileName: string;
  bytesHashed: number;
  candidatesFound: number;
  cacheHits: number;
}

export interface DuplicateCopy {
  video: VideoItem;
  size: number;
  lastModified: number;
  canDelete: boolean;
}

export interface DuplicateGroup {
  /** Stable identifier derived from strategy ID + hash */
  id: string;
  matchKind: DuplicateMatchKind;
  /** Lowercase hex SHA-256 content hash */
  hash: string;
  /** File size of a single copy in bytes */
  fileSize: number;
  width: number;
  height: number;
  durationMs: number;
  thumbnailUri: string | null;
  /** Total recoverable bytes if keeping 1 copy: (copies.length - 1) * fileSize */
  potentialSavingsBytes: number;
  /** All identical copies sharing this content hash */
  copies: DuplicateCopy[];
}

export interface DuplicateScanResult {
  folderUri: string;
  strategyId: DuplicateMatchKind;
  scannedAt: number;
  durationMs: number;
  totalVideosScanned: number;
  candidateFilesHashed: number;
  cacheHits: number;
  bytesHashed: number;
  inaccessibleCount: number;
  permissionErrorCount: number;
  cancelled: boolean;
  groups: DuplicateGroup[];
  totalDuplicateFiles: number;
  totalPotentialSavingsBytes: number;
  updatedHashCache: Record<string, CachedFileHashEntry>;
}
