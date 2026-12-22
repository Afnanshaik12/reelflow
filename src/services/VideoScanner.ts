import { Platform } from 'react-native';
import { Directory, File } from 'expo-file-system';
import {
  FolderAccessError,
  type FolderScanResult,
  type VideoItem,
} from '../types/video';
import {
  compareNaturalNames,
  extractFileName,
  extractFolderName,
  formatVideoTitle,
  getFileExtension,
  isPickerCancelledError,
  isSupportedVideoFile,
} from '../utils/videoUtils';

const MAX_SCAN_DEPTH = 3;
const MAX_TOTAL_ENTRIES = 12000;

function classifyAccessError(error: unknown): FolderAccessError {
  if (error instanceof FolderAccessError) {
    return error;
  }

  const raw =
    error instanceof Error
      ? `${error.name}: ${error.message}`
      : String(error ?? 'Unknown error');
  const lower = raw.toLowerCase();

  if (isPickerCancelledError(error)) {
    return new FolderAccessError('cancelled', 'Folder selection was cancelled.');
  }

  if (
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

/**
 * Opens Android's native Storage Access Framework (SAF) folder picker.
 * expo-file-system calls Intent.ACTION_OPEN_DOCUMENT_TREE and automatically
 * invokes ContentResolver.takePersistableUriPermission() on Android so access
 * persists across app restarts and device reboots.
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
    const picked = await Directory.pickDirectoryAsync(initialUri ?? undefined);
    const folderUri = picked?.uri;
    if (!folderUri) {
      return null;
    }

    return {
      folderUri,
      folderName: extractFolderName(folderUri),
    };
  } catch (error) {
    if (isPickerCancelledError(error)) {
      return null;
    }
    throw classifyAccessError(error);
  }
}

/**
 * Scans a SAF or local directory recursively (bounded depth & entry cap) for
 * supported video files without reading file bytes or calling slow per-file IPC.
 * Never modifies, copies, or deletes any user files.
 */
export async function scanVideoFolder(folderUri: string): Promise<FolderScanResult> {
  if (!folderUri) {
    throw new FolderAccessError('folder_missing', 'No folder selected.');
  }

  const folderName = extractFolderName(folderUri);
  const videos: VideoItem[] = [];
  const seenUris = new Set<string>();
  let totalEntries = 0;
  let skippedCount = 0;
  let truncated = false;

  // Breadth-first traversal keeps shallow folders instant while supporting organized subfolders.
  const queue: Array<{ dir: Directory; depth: number }> = [
    { dir: new Directory(folderUri), depth: 0 },
  ];

  // Yield briefly so React can paint the scanning indicator before synchronous SAF list calls.
  await new Promise<void>((resolve) => setTimeout(resolve, 16));

  try {
    while (queue.length > 0) {
      const current = queue.shift()!;
      const entries = current.dir.list();

      for (const entry of entries) {
        totalEntries += 1;
        if (totalEntries > MAX_TOTAL_ENTRIES) {
          truncated = true;
          break;
        }

        if (entry instanceof Directory) {
          if (current.depth < MAX_SCAN_DEPTH) {
            const subName = extractFileName(entry.uri);
            if (!subName.startsWith('.')) {
              queue.push({ dir: entry, depth: current.depth + 1 });
            }
          }
          continue;
        }

        if (entry instanceof File) {
          const uri = entry.uri;
          if (!uri || seenUris.has(uri)) {
            continue;
          }

          const fileName = extractFileName(uri);
          if (!isSupportedVideoFile(fileName)) {
            skippedCount += 1;
            continue;
          }

          seenUris.add(uri);
          videos.push({
            id: uri,
            uri,
            name: fileName,
            displayName: formatVideoTitle(fileName),
            extension: getFileExtension(fileName),
          });
        }
      }

      if (truncated) {
        break;
      }

      // Yield back to UI thread between subdirectories for large collections.
      if (queue.length > 0) {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
    }
  } catch (error) {
    throw classifyAccessError(error);
  }

  videos.sort((a, b) => compareNaturalNames(a.name, b.name));

  return {
    folderUri,
    folderName,
    videos,
    scannedAt: Date.now(),
    totalEntries,
    skippedCount,
    truncated,
  };
}
