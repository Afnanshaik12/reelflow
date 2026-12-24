import { Platform } from 'react-native';
import { Directory, File } from 'expo-file-system';
import {
  isNativeSafAvailable,
  nativeGetPermissionStatusAsync,
  nativePickDirectoryAsync,
  nativeScanDirectoryAsync,
} from '../../modules/reelflow-saf';
import {
  FolderAccessError,
  type FolderScanResult,
  type ScanDiagnostics,
  type VideoItem,
} from '../types/video';
import {
  classifyVideoCandidate,
  compareNaturalNames,
  extractFileName,
  extractFolderName,
  formatVideoTitle,
  isPickerCancelledError,
} from '../utils/videoUtils';

const MAX_SCAN_DEPTH = 5;
const MAX_TOTAL_ENTRIES = 15000;
const MAX_VERBOSE_LOGS = 40;
const MAX_SAMPLE_REJECTED = 5;
const LOG_TAG = '[ReelFlowSAF]';

function classifyAccessError(error: unknown): FolderAccessError {
  if (error instanceof FolderAccessError) {
    return error;
  }

  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';
  const raw =
    error instanceof Error
      ? `${error.name}: ${error.message}`
      : String(error ?? 'Unknown error');
  const lower = `${code} ${raw}`.toLowerCase();

  if (isPickerCancelledError(error)) {
    return new FolderAccessError('cancelled', 'Folder selection was cancelled.');
  }

  if (
    code === 'PERMISSION_REVOKED' ||
    lower.includes('permission') ||
    lower.includes('securityexception') ||
    lower.includes('eacces') ||
    lower.includes('denied') ||
    lower.includes('not granted')
  ) {
    return new FolderAccessError(
      'permission_revoked',
      'Access to this folder was revoked or expired. Please select the folder again to continue watching.'
    );
  }

  if (
    code === 'FOLDER_INVALID' ||
    lower.includes('does not exist') ||
    lower.includes('not found') ||
    lower.includes('enoent') ||
    lower.includes('no such file')
  ) {
    return new FolderAccessError(
      'folder_missing',
      'This folder could not be found on your device. It may have been moved or deleted.'
    );
  }

  return new FolderAccessError(
    'unknown',
    'Unable to read videos from this folder. Please try selecting it again.'
  );
}

function recordRejection(
  reasons: Record<string, number>,
  sampleRejected: string[],
  reason: string,
  name: string,
  mimeType: string | null
) {
  reasons[reason] = (reasons[reason] ?? 0) + 1;
  if (sampleRejected.length < MAX_SAMPLE_REJECTED) {
    sampleRejected.push(`${name} (${mimeType ?? 'no-mime'} -> ${reason})`);
  }
}

/**
 * Opens Android's native Storage Access Framework (ACTION_OPEN_DOCUMENT_TREE) picker.
 * Uses the native ReelFlowSaf module when available for explicit persistable READ-only
 * permissions and accurate display names, falling back cleanly to expo-file-system.
 */
export async function pickVideoFolder(initialUri?: string | null): Promise<{
  folderUri: string;
  folderName: string;
} | null> {
  if (Platform.OS === 'web') {
    throw new FolderAccessError(
      'unsupported_platform',
      'Folder selection via Android Storage Access Framework is available on Android devices.'
    );
  }

  try {
    if (isNativeSafAvailable()) {
      const picked = await nativePickDirectoryAsync(initialUri);
      if (!picked?.uri) {
        console.log(`${LOG_TAG} Picker returned cancelled/null`);
        return null;
      }

      const folderName = picked.displayName?.trim() || extractFolderName(picked.uri);
      console.log(`${LOG_TAG} Picked folder (native SAF)`, {
        uri: picked.uri,
        folderName,
        isTreeUri: picked.isTreeUri,
        hasReadPermission: picked.hasReadPermission,
        hasWritePermission: picked.hasWritePermission,
        takePermissionError: picked.takePermissionError,
        persistedCount: picked.persistedCount,
      });

      return {
        folderUri: picked.uri,
        folderName,
      };
    }

    // Fallback path (Expo Go / non-native test builds)
    const picked = await Directory.pickDirectoryAsync(initialUri ?? undefined);
    const folderUri = picked?.uri;
    if (!folderUri) {
      console.log(`${LOG_TAG} Fallback picker cancelled/null`);
      return null;
    }

    const folderName = extractFolderName(folderUri);
    console.log(`${LOG_TAG} Picked folder (expo-file-system fallback)`, {
      uri: folderUri,
      folderName,
    });

    return {
      folderUri,
      folderName,
    };
  } catch (error) {
    if (isPickerCancelledError(error)) {
      return null;
    }
    console.warn(`${LOG_TAG} Error picking folder:`, error);
    throw classifyAccessError(error);
  }
}

/**
 * Scans a selected Android SAF folder using native DocumentsContract queries
 * (supports opaque content:// URIs, MIME types, real display names, and nested subfolders).
 * Never modifies, copies, or deletes user files and never uses broad storage permissions.
 */
export async function scanVideoFolder(folderUri: string): Promise<FolderScanResult> {
  if (!folderUri) {
    throw new FolderAccessError('folder_missing', 'No folder selected.');
  }

  const cleanFolderUri = folderUri.replace(/\/+$/, '');
  const fallbackFolderName = extractFolderName(cleanFolderUri);

  console.log(`${LOG_TAG} Starting scan`, {
    folderUri: cleanFolderUri,
    engine: isNativeSafAvailable() ? 'native-DocumentsContract' : 'expo-file-system-fallback',
  });

  if (isNativeSafAvailable()) {
    return scanWithNativeSaf(cleanFolderUri, fallbackFolderName);
  }

  return scanWithExpoFileSystemFallback(cleanFolderUri, fallbackFolderName);
}

async function scanWithNativeSaf(
  folderUri: string,
  fallbackFolderName: string
): Promise<FolderScanResult> {
  try {
    const permStatus = await nativeGetPermissionStatusAsync(folderUri);
    console.log(`${LOG_TAG} Persisted permission check`, permStatus);

    const nativeResult = await nativeScanDirectoryAsync(
      folderUri,
      MAX_SCAN_DEPTH,
      MAX_TOTAL_ENTRIES
    );

    if (!nativeResult) {
      throw new FolderAccessError('unknown', 'Native SAF scanner returned no result.');
    }

    const folderName = nativeResult.folderName?.trim() || fallbackFolderName;
    const videos: VideoItem[] = [];
    const seenUris = new Set<string>();
    const rejectionReasons: Record<string, number> = {};
    const sampleRejected: string[] = [];
    let matchedByMime = 0;
    let matchedByExtension = 0;
    let skippedCount = 0;

    nativeResult.entries.forEach((entry, idx) => {
      if (!entry.uri || seenUris.has(entry.uri)) {
        return;
      }

      const check = classifyVideoCandidate({
        name: entry.name,
        uri: entry.uri,
        mimeType: entry.mimeType,
        size: entry.size,
      });

      if (idx < MAX_VERBOSE_LOGS) {
        console.log(`${LOG_TAG} Entry[${idx}]`, {
          name: check.resolvedName,
          mimeType: check.normalizedMime,
          size: entry.size,
          depth: entry.depth,
          accepted: check.accepted,
          detectedBy: check.detectedBy,
          reason: check.reason,
        });
      }

      if (!check.accepted) {
        skippedCount += 1;
        recordRejection(
          rejectionReasons,
          sampleRejected,
          check.reason ?? 'unknown',
          check.resolvedName,
          check.normalizedMime
        );
        return;
      }

      if (check.detectedBy === 'mime') {
        matchedByMime += 1;
      } else if (check.detectedBy === 'extension') {
        matchedByExtension += 1;
      } else {
        matchedByMime += 1;
      }

      seenUris.add(entry.uri);
      videos.push({
        id: entry.uri,
        uri: entry.uri,
        name: check.resolvedName,
        displayName: formatVideoTitle(check.resolvedName),
        extension: check.extension,
        mimeType: check.normalizedMime,
        size: entry.size >= 0 ? entry.size : null,
        sourceFolderUri: nativeResult.folderUri,
        canDelete:
          Boolean(nativeResult.hasWritePermission) &&
          (entry.supportsDelete !== false),
      });
    });

    videos.sort((a, b) => compareNaturalNames(a.name, b.name));

    const scannedAt = Date.now();
    const diagnostics: ScanDiagnostics = {
      folderUri: nativeResult.folderUri,
      folderName,
      usedNativeSaf: true,
      isTreeUri: nativeResult.isTreeUri,
      hasReadPermission: nativeResult.hasReadPermission,
      directoriesVisited: nativeResult.directoriesVisited,
      documentsDiscovered: nativeResult.documentsDiscovered,
      validVideos: videos.length,
      matchedByMime,
      matchedByExtension,
      skippedCount,
      queryErrors: nativeResult.queryErrors,
      truncated: nativeResult.truncated,
      rejectionReasons,
      sampleRejected,
      scannedAt,
    };

    console.log(`${LOG_TAG} Scan complete (native)`, {
      folderName,
      directoriesVisited: diagnostics.directoriesVisited,
      documentsDiscovered: diagnostics.documentsDiscovered,
      validVideos: diagnostics.validVideos,
      matchedByMime,
      matchedByExtension,
      skippedCount,
      queryErrors: diagnostics.queryErrors,
      hasReadPermission: diagnostics.hasReadPermission,
      rejectionReasons,
      sampleRejected,
    });

    // If zero documents were returned AND persisted read permission is gone, surface clear recovery error
    if (
      diagnostics.documentsDiscovered === 0 &&
      !diagnostics.hasReadPermission &&
      diagnostics.queryErrors > 0
    ) {
      throw new FolderAccessError(
        'permission_revoked',
        'Access to this folder was revoked or expired. Please select the folder again to continue watching.'
      );
    }

    return {
      folderUri: nativeResult.folderUri,
      folderName,
      videos,
      scannedAt,
      totalEntries: diagnostics.documentsDiscovered,
      skippedCount,
      truncated: diagnostics.truncated,
      diagnostics,
    };
  } catch (error) {
    console.warn(`${LOG_TAG} Native scan failed:`, error);
    throw classifyAccessError(error);
  }
}

/**
 * Fallback scanner used when the native ReelFlowSaf module is unavailable (e.g. Expo Go / Web).
 * Checks File.type (MIME type) in addition to extension and guards against cyclic SAF tree URIs.
 */
async function scanWithExpoFileSystemFallback(
  folderUri: string,
  folderName: string
): Promise<FolderScanResult> {
  const videos: VideoItem[] = [];
  const seenFileUris = new Set<string>();
  const seenDirUris = new Set<string>();
  const rejectionReasons: Record<string, number> = {};
  const sampleRejected: string[] = [];
  let documentsDiscovered = 0;
  let directoriesVisited = 0;
  let matchedByMime = 0;
  let matchedByExtension = 0;
  let skippedCount = 0;
  let truncated = false;

  const normalizedRoot = folderUri.replace(/\/+$/, '');
  seenDirUris.add(normalizedRoot);

  const queue: Array<{ dir: Directory; depth: number }> = [
    { dir: new Directory(folderUri), depth: 0 },
  ];

  await new Promise<void>((resolve) => setTimeout(resolve, 16));

  try {
    while (queue.length > 0) {
      const current = queue.shift()!;
      directoriesVisited += 1;
      const entries = current.dir.list();

      for (const entry of entries) {
        documentsDiscovered += 1;
        if (documentsDiscovered > MAX_TOTAL_ENTRIES) {
          truncated = true;
          break;
        }

        const rawUri = entry.uri ?? '';
        const cleanUri = rawUri.replace(/\/+$/, '');

        if (entry instanceof Directory) {
          const subName = extractFileName(cleanUri);
          // Guard against expo-file-system DocumentFile.fromTreeUri returning root tree again
          if (
            !subName.startsWith('.') &&
            current.depth < MAX_SCAN_DEPTH &&
            !seenDirUris.has(cleanUri) &&
            !cleanUri.includes('/document/')
          ) {
            seenDirUris.add(cleanUri);
            queue.push({ dir: new Directory(cleanUri), depth: current.depth + 1 });
          } else if (cleanUri.includes('/document/')) {
            console.log(
              `${LOG_TAG} Fallback skipped nested SAF subfolder (requires native ReelFlowSaf build): ${subName}`
            );
          }
          continue;
        }

        if (entry instanceof File) {
          if (!rawUri || seenFileUris.has(rawUri)) {
            continue;
          }

          let mimeType: string | null = null;
          try {
            mimeType = entry.type ?? null;
          } catch {
            mimeType = null;
          }

          const check = classifyVideoCandidate({
            name: entry.name,
            uri: rawUri,
            mimeType,
          });

          if (documentsDiscovered <= MAX_VERBOSE_LOGS) {
            console.log(`${LOG_TAG} Fallback entry`, {
              name: check.resolvedName,
              mimeType: check.normalizedMime,
              accepted: check.accepted,
              detectedBy: check.detectedBy,
              reason: check.reason,
            });
          }

          if (!check.accepted) {
            skippedCount += 1;
            recordRejection(
              rejectionReasons,
              sampleRejected,
              check.reason ?? 'unknown',
              check.resolvedName,
              check.normalizedMime
            );
            continue;
          }

          if (check.detectedBy === 'mime') {
            matchedByMime += 1;
          } else {
            matchedByExtension += 1;
          }

          seenFileUris.add(rawUri);
          videos.push({
            id: rawUri,
            uri: rawUri,
            name: check.resolvedName,
            displayName: formatVideoTitle(check.resolvedName),
            extension: check.extension,
            mimeType: check.normalizedMime,
          });
        }
      }

      if (truncated) {
        break;
      }
      if (queue.length > 0) {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
    }
  } catch (error) {
    console.warn(`${LOG_TAG} Fallback scan failed:`, error);
    throw classifyAccessError(error);
  }

  videos.sort((a, b) => compareNaturalNames(a.name, b.name));

  const scannedAt = Date.now();
  const diagnostics: ScanDiagnostics = {
    folderUri: normalizedRoot,
    folderName,
    usedNativeSaf: false,
    isTreeUri: normalizedRoot.includes('/tree/'),
    hasReadPermission: documentsDiscovered > 0,
    directoriesVisited,
    documentsDiscovered,
    validVideos: videos.length,
    matchedByMime,
    matchedByExtension,
    skippedCount,
    queryErrors: 0,
    truncated,
    rejectionReasons,
    sampleRejected,
    scannedAt,
  };

  console.log(`${LOG_TAG} Scan complete (fallback)`, diagnostics);

  return {
    folderUri: normalizedRoot,
    folderName,
    videos,
    scannedAt,
    totalEntries: documentsDiscovered,
    skippedCount,
    truncated,
    diagnostics,
  };
}
