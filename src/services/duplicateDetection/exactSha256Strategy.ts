import {
  calculateGroupRecoverableBytes,
  isHashCacheEntryValid,
  summarizeDuplicateGroups,
} from './storage';
import type {
  CachedFileHashEntry,
  DuplicateCopy,
  DuplicateDetectionStrategy,
  DuplicateGroup,
  DuplicateScanContext,
  DuplicateScanResult,
} from './types';
import type { VideoItem } from '../../types/video';

interface SizedCandidate {
  video: VideoItem;
  size: number;
  lastModified: number;
  canDelete: boolean;
}

/**
 * Exact content duplicate detector using streaming SHA-256 hashing.
 *
 * Pipeline:
 * 1. Exact byte-size bucketing (performance optimization only; files with different
 *    byte sizes can mathematically never share the same SHA-256 content hash).
 * 2. Full streaming SHA-256 hashing (64 KB buffer) for every file in a size-collision
 *    bucket (>= 2 files). Reuses cached hashes when size & lastModified match.
 * 3. Groups strictly by identical SHA-256 hex digest — never by filename or size alone.
 * 4. Extracts resolution, duration, and scaled thumbnail for confirmed duplicate groups.
 */
export const exactSha256Strategy: DuplicateDetectionStrategy = {
  id: 'exact-sha256',
  label: 'Exact Match (SHA-256)',
  description:
    'Detects byte-identical videos using streaming SHA-256 content hashing, even when filenames differ.',

  async run(
    videos: VideoItem[],
    context: DuplicateScanContext
  ): Promise<DuplicateScanResult> {
    const startedAt = Date.now();
    const updatedHashCache: Record<string, CachedFileHashEntry> = {
      ...context.hashCache,
    };

    let inaccessibleCount = 0;
    let permissionErrorCount = 0;
    let bytesHashed = 0;
    let candidateFilesHashed = 0;
    let cacheHits = 0;

    // Stage 1: Verify sizes / access for all videos (batched to avoid UI stalls)
    const sizeBuckets = new Map<number, SizedCandidate[]>();
    const accessUris = videos.map((v) => v.uri);
    const batchSize = 100;
    const accessMap: Record<
      string,
      {
        status: 'available' | 'missing' | 'permission_denied' | 'unknown';
        size: number | null;
        lastModified: number;
        canDelete: boolean;
      }
    > = {};

    for (let i = 0; i < accessUris.length; i += batchSize) {
      if (context.isCancelled()) {
        return buildResult({
          folderUri: context.folderUri,
          startedAt,
          totalVideosScanned: videos.length,
          candidateFilesHashed,
          cacheHits,
          bytesHashed,
          inaccessibleCount,
          permissionErrorCount,
          cancelled: true,
          groups: [],
          updatedHashCache,
        });
      }

      const slice = accessUris.slice(i, i + batchSize);
      const checked = await context.accessProvider(slice);
      Object.assign(accessMap, checked);

      context.onProgress({
        phase: 'sizing',
        current: Math.min(videos.length, i + slice.length),
        total: videos.length,
        currentFileName: videos[Math.min(videos.length - 1, i + slice.length - 1)]?.displayName ?? '',
        bytesHashed,
        candidatesFound: 0,
        cacheHits,
      });
    }

    for (const video of videos) {
      const info = accessMap[video.uri];
      if (info?.status === 'permission_denied') {
        permissionErrorCount += 1;
        inaccessibleCount += 1;
        continue;
      }
      if (info?.status === 'missing') {
        inaccessibleCount += 1;
        continue;
      }

      const resolvedSize =
        typeof info?.size === 'number' && info.size > 0
          ? info.size
          : typeof video.size === 'number' && video.size > 0
            ? video.size
            : 0;

      if (resolvedSize <= 0) {
        inaccessibleCount += 1;
        continue;
      }

      const candidate: SizedCandidate = {
        video: {
          ...video,
          size: resolvedSize,
          canDelete:
            typeof info?.canDelete === 'boolean'
              ? info.canDelete
              : Boolean(video.canDelete),
        },
        size: resolvedSize,
        lastModified: info?.lastModified ?? 0,
        canDelete:
          typeof info?.canDelete === 'boolean'
            ? info.canDelete
            : Boolean(video.canDelete),
      };

      const existingBucket = sizeBuckets.get(resolvedSize);
      if (existingBucket) {
        existingBucket.push(candidate);
      } else {
        sizeBuckets.set(resolvedSize, [candidate]);
      }
    }

    // Only hash files that share the exact same byte size with at least one other file
    const candidates: SizedCandidate[] = [];
    for (const bucket of sizeBuckets.values()) {
      if (bucket.length >= 2) {
        candidates.push(...bucket);
      }
    }

    // Stage 2: Full streaming SHA-256 content hashing
    const hashGroups = new Map<string, DuplicateCopy[]>();

    for (let i = 0; i < candidates.length; i += 1) {
      if (context.isCancelled()) {
        return buildResult({
          folderUri: context.folderUri,
          startedAt,
          totalVideosScanned: videos.length,
          candidateFilesHashed,
          cacheHits,
          bytesHashed,
          inaccessibleCount,
          permissionErrorCount,
          cancelled: true,
          groups: [],
          updatedHashCache,
        });
      }

      const candidate = candidates[i];
      context.onProgress({
        phase: 'hashing',
        current: i + 1,
        total: candidates.length,
        currentFileName: candidate.video.displayName,
        bytesHashed,
        candidatesFound: candidates.length,
        cacheHits,
      });

      const cached = updatedHashCache[candidate.video.uri];
      let hash: string | null = null;

      if (isHashCacheEntryValid(cached, candidate.size, candidate.lastModified)) {
        hash = cached.hash;
        cacheHits += 1;
      } else {
        const res = await context.hashProvider(candidate.video.uri);
        if (res.status === 'cancelled' || context.isCancelled()) {
          return buildResult({
            folderUri: context.folderUri,
            startedAt,
            totalVideosScanned: videos.length,
            candidateFilesHashed,
            cacheHits,
            bytesHashed,
            inaccessibleCount,
            permissionErrorCount,
            cancelled: true,
            groups: [],
            updatedHashCache,
          });
        }
        if (res.status === 'permission_denied') {
          permissionErrorCount += 1;
          inaccessibleCount += 1;
          continue;
        }
        if (res.status !== 'ok' || !res.hash) {
          inaccessibleCount += 1;
          continue;
        }

        hash = res.hash;
        bytesHashed += Math.max(0, res.bytesRead || candidate.size);
        candidateFilesHashed += 1;

        updatedHashCache[candidate.video.uri] = {
          uri: candidate.video.uri,
          size: candidate.size,
          lastModified: candidate.lastModified,
          hash,
          cachedAt: Date.now(),
        };
      }

      const copy: DuplicateCopy = {
        video: candidate.video,
        size: candidate.size,
        lastModified: candidate.lastModified,
        canDelete: candidate.canDelete,
      };
      const existing = hashGroups.get(hash);
      if (existing) {
        existing.push(copy);
      } else {
        hashGroups.set(hash, [copy]);
      }
    }

    // Keep strictly confirmed exact duplicates (>= 2 files with identical SHA-256 hash)
    const confirmed = Array.from(hashGroups.entries()).filter(
      ([, copies]) => copies.length >= 2
    );

    // Stage 3: Extract resolution, duration, and thumbnail once per confirmed duplicate group
    const groups: DuplicateGroup[] = [];
    for (let i = 0; i < confirmed.length; i += 1) {
      if (context.isCancelled()) {
        return buildResult({
          folderUri: context.folderUri,
          startedAt,
          totalVideosScanned: videos.length,
          candidateFilesHashed,
          cacheHits,
          bytesHashed,
          inaccessibleCount,
          permissionErrorCount,
          cancelled: true,
          groups: [],
          updatedHashCache,
        });
      }

      const [hash, copies] = confirmed[i];
      // Deterministic copy order (natural filename order)
      copies.sort((a, b) =>
        a.video.name.localeCompare(b.video.name, undefined, {
          numeric: true,
          sensitivity: 'base',
        })
      );

      context.onProgress({
        phase: 'metadata',
        current: i + 1,
        total: confirmed.length,
        currentFileName: copies[0]?.video.displayName ?? '',
        bytesHashed,
        candidatesFound: candidates.length,
        cacheHits,
      });

      const meta = await context.metadataProvider(
        copies[0].video.uri,
        hash.slice(0, 24)
      );

      groups.push({
        id: `exact-sha256:${hash}`,
        matchKind: 'exact-sha256',
        hash,
        fileSize: copies[0].size,
        width: meta.width,
        height: meta.height,
        durationMs: meta.durationMs,
        thumbnailUri: meta.thumbnailUri,
        potentialSavingsBytes: calculateGroupRecoverableBytes(copies),
        copies,
      });
    }

    // Sort groups by largest recoverable storage first
    groups.sort((a, b) => b.potentialSavingsBytes - a.potentialSavingsBytes);

    return buildResult({
      folderUri: context.folderUri,
      startedAt,
      totalVideosScanned: videos.length,
      candidateFilesHashed,
      cacheHits,
      bytesHashed,
      inaccessibleCount,
      permissionErrorCount,
      cancelled: false,
      groups,
      updatedHashCache,
    });
  },
};

function buildResult(params: {
  folderUri: string;
  startedAt: number;
  totalVideosScanned: number;
  candidateFilesHashed: number;
  cacheHits: number;
  bytesHashed: number;
  inaccessibleCount: number;
  permissionErrorCount: number;
  cancelled: boolean;
  groups: DuplicateGroup[];
  updatedHashCache: Record<string, CachedFileHashEntry>;
}): DuplicateScanResult {
  const { totalDuplicateFiles, totalPotentialSavingsBytes } = summarizeDuplicateGroups(
    params.groups
  );
  return {
    folderUri: params.folderUri,
    strategyId: 'exact-sha256',
    scannedAt: Date.now(),
    durationMs: Math.max(0, Date.now() - params.startedAt),
    totalVideosScanned: params.totalVideosScanned,
    candidateFilesHashed: params.candidateFilesHashed,
    cacheHits: params.cacheHits,
    bytesHashed: params.bytesHashed,
    inaccessibleCount: params.inaccessibleCount,
    permissionErrorCount: params.permissionErrorCount,
    cancelled: params.cancelled,
    groups: params.groups,
    totalDuplicateFiles,
    totalPotentialSavingsBytes,
    updatedHashCache: params.updatedHashCache,
  };
}
