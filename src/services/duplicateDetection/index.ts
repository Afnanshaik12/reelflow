import { Platform } from 'react-native';
import {
  isNativeSafAvailable,
  nativeCancelDuplicateScan,
  nativeCheckDocumentsAccessAsync,
  nativeExtractVideoMetadataAsync,
  nativeHashDocumentSha256Async,
  nativeResetDuplicateScanCancel,
} from '../../../modules/reelflow-saf';
import type { VideoItem } from '../../types/video';
import { exactSha256Strategy } from './exactSha256Strategy';
import { DuplicateCacheStorage } from './storage';
import type {
  DuplicateAccessInfo,
  DuplicateDetectionStrategy,
  DuplicateMatchKind,
  DuplicateScanProgress,
  DuplicateScanResult,
} from './types';

export * from './types';
export * from './storage';

const STRATEGIES: Record<DuplicateMatchKind, DuplicateDetectionStrategy> = {
  'exact-sha256': exactSha256Strategy,
};

export function getDuplicateDetectionStrategy(
  id: DuplicateMatchKind = 'exact-sha256'
): DuplicateDetectionStrategy {
  return STRATEGIES[id];
}

export function isDuplicateDetectorSupported(): boolean {
  return Platform.OS === 'android' && isNativeSafAvailable();
}

export async function requestDuplicateScanCancel(): Promise<void> {
  await nativeCancelDuplicateScan();
}

async function nativeAccessProvider(
  uris: string[]
): Promise<Record<string, DuplicateAccessInfo>> {
  const map: Record<string, DuplicateAccessInfo> = {};
  const results = await nativeCheckDocumentsAccessAsync(uris);
  if (!results) {
    for (const uri of uris) {
      map[uri] = {
        uri,
        status: 'unknown',
        size: null,
        lastModified: 0,
        canDelete: false,
      };
    }
    return map;
  }

  for (const entry of results) {
    map[entry.uri] = {
      uri: entry.uri,
      status: entry.status,
      size: entry.size >= 0 ? entry.size : null,
      lastModified: typeof entry.lastModified === 'number' ? entry.lastModified : 0,
      canDelete: entry.canDelete,
    };
  }
  return map;
}

export async function runDuplicateScan(params: {
  folderUri: string;
  videos: VideoItem[];
  strategyId?: DuplicateMatchKind;
  isCancelled: () => boolean;
  onProgress: (progress: DuplicateScanProgress) => void;
}): Promise<DuplicateScanResult> {
  if (!isDuplicateDetectorSupported()) {
    throw new Error(
      'Exact SHA-256 duplicate detection requires the ReelFlow Android build with native SAF support.'
    );
  }

  await nativeResetDuplicateScanCancel();
  const strategy = getDuplicateDetectionStrategy(params.strategyId ?? 'exact-sha256');
  const hashCache = await DuplicateCacheStorage.loadHashCache();

  const result = await strategy.run(params.videos, {
    folderUri: params.folderUri,
    isCancelled: params.isCancelled,
    onProgress: params.onProgress,
    hashCache,
    accessProvider: nativeAccessProvider,
    hashProvider: async (uri) => {
      const res = await nativeHashDocumentSha256Async(uri);
      if (!res) {
        return {
          uri,
          status: 'error',
          hash: null,
          bytesRead: 0,
          error: 'Native SHA-256 module unavailable',
        };
      }
      return res;
    },
    metadataProvider: async (uri, cacheKey) => {
      const meta = await nativeExtractVideoMetadataAsync(uri, cacheKey);
      if (!meta) {
        return {
          uri,
          width: 0,
          height: 0,
          durationMs: 0,
          thumbnailUri: null,
        };
      }
      return meta;
    },
  });

  // Always persist newly computed hashes (even on cancel, so resuming is faster)
  await DuplicateCacheStorage.saveHashCache(result.updatedHashCache);

  if (!result.cancelled) {
    await DuplicateCacheStorage.saveLastScan(result);
  }

  return result;
}

export interface CopyRecheckResult {
  ok: boolean;
  reason?: 'missing' | 'permission_denied' | 'hash_mismatch' | 'error';
  message?: string;
}

/**
 * Re-verifies a duplicate copy directly from Android SAF before deleting it,
 * ensuring the file still exists and its SHA-256 content hash still matches the group.
 */
export async function verifyDuplicateCopyBeforeDelete(
  uri: string,
  expectedHash: string
): Promise<CopyRecheckResult> {
  if (!isDuplicateDetectorSupported()) {
    return {
      ok: false,
      reason: 'error',
      message: 'Native SAF verification is unavailable in this build.',
    };
  }

  await nativeResetDuplicateScanCancel();
  const res = await nativeHashDocumentSha256Async(uri);
  if (!res) {
    return { ok: false, reason: 'error', message: 'Unable to verify file before deletion.' };
  }
  if (res.status === 'missing') {
    return {
      ok: false,
      reason: 'missing',
      message: 'This file no longer exists on your device.',
    };
  }
  if (res.status === 'permission_denied') {
    return {
      ok: false,
      reason: 'permission_denied',
      message: 'Permission to read this file was revoked.',
    };
  }
  if (res.status !== 'ok' || !res.hash) {
    return {
      ok: false,
      reason: 'error',
      message: res.error || 'Could not verify file contents before deletion.',
    };
  }
  if (res.hash !== expectedHash) {
    return {
      ok: false,
      reason: 'hash_mismatch',
      message: 'This file changed since the last scan. Please rescan before deleting.',
    };
  }
  return { ok: true };
}
