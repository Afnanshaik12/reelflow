import { Platform } from 'react-native';
import {
  isNativeSafAvailable,
  nativeCheckDocumentsAccessAsync,
  nativeDeleteDocumentAsync,
} from '../../modules/reelflow-saf';
import type {
  CollectionVideoRef,
  DeleteVideoResult,
  VideoAccessCheckResult,
} from '../types/video';

/**
 * Deletes a local video file using Android Storage Access Framework (DocumentsContract.deleteDocument).
 * Never uses broad storage permissions, never bypasses Android restrictions, and never
 * reports success unless the platform explicitly confirmed deletion.
 */
export async function deleteVideoPermanently(uri: string): Promise<DeleteVideoResult> {
  const cleanUri = uri?.trim();
  if (!cleanUri) {
    return {
      status: 'failed',
      uri: uri ?? '',
      message: 'Invalid video URI.',
    };
  }

  if (Platform.OS !== 'android') {
    return {
      status: 'unsupported',
      uri: cleanUri,
      message: 'Permanent deletion via Storage Access Framework is supported on Android devices.',
    };
  }

  if (!isNativeSafAvailable()) {
    return {
      status: 'unsupported',
      uri: cleanUri,
      message:
        'Permanent deletion requires the ReelFlow Android build with native SAF support.',
    };
  }

  try {
    const result = await nativeDeleteDocumentAsync(cleanUri);
    if (!result) {
      return {
        status: 'unsupported',
        uri: cleanUri,
        message:
          'Permanent deletion is not available in this build. Please update ReelFlow to the latest Android APK.',
      };
    }

    return {
      status: result.status,
      uri: result.uri || cleanUri,
      message: result.message,
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unexpected error while deleting video.';
    return {
      status: 'failed',
      uri: cleanUri,
      message,
    };
  }
}

/**
 * Revalidates stored SAF content URIs against Android ContentResolver in the background.
 * When native SAF is unavailable (e.g. Expo Go / tests), returns 'unknown' so references
 * are never falsely marked missing.
 */
export async function checkCollectionVideosAccess(
  refs: CollectionVideoRef[]
): Promise<Record<string, VideoAccessCheckResult>> {
  const map: Record<string, VideoAccessCheckResult> = {};
  if (refs.length === 0) {
    return map;
  }

  const uris = Array.from(new Set(refs.map((r) => r.uri).filter(Boolean)));
  if (Platform.OS !== 'android' || !isNativeSafAvailable()) {
    for (const uri of uris) {
      map[uri] = { uri, status: 'unknown', canDelete: false };
    }
    return map;
  }

  try {
    const results = await nativeCheckDocumentsAccessAsync(uris);
    if (!results) {
      for (const uri of uris) {
        map[uri] = { uri, status: 'unknown', canDelete: false };
      }
      return map;
    }

    for (const entry of results) {
      map[entry.uri] = {
        uri: entry.uri,
        status: entry.status,
        name: entry.name,
        mimeType: entry.mimeType,
        size: entry.size >= 0 ? entry.size : null,
        canDelete: entry.canDelete,
        hasReadPermission: entry.hasReadPermission,
        hasWritePermission: entry.hasWritePermission,
      };
    }
  } catch {
    for (const uri of uris) {
      map[uri] = { uri, status: 'unknown', canDelete: false };
    }
  }

  return map;
}
