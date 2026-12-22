export const SUPPORTED_VIDEO_EXTENSIONS = new Set([
  '.mp4',
  '.mov',
  '.mkv',
  '.webm',
  '.m4v',
  '.3gp',
  '.3gpp',
  '.avi',
  '.ts',
  '.mts',
]);

/**
 * Safely decodes URI components without throwing on malformed percent sequences.
 */
export function safeDecodeUri(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * Extracts a clean, human-readable filename from a SAF content:// or file:// URI.
 * Handles encoded separators like %3A (':') and %2F ('/').
 */
export function extractFileName(uri: string): string {
  const withoutQuery = uri.split('?')[0]?.split('#')[0] ?? uri;
  const trimmed = withoutQuery.replace(/\/+$/, '');
  const decoded = safeDecodeUri(trimmed);

  // Android SAF URIs often look like:
  // content://.../tree/primary%3ADownload%2FReels/document/primary%3ADownload%2FReels%2Fclip.mp4
  const afterColon = decoded.includes(':') ? decoded.slice(decoded.lastIndexOf(':') + 1) : decoded;
  const lastSlash = afterColon.lastIndexOf('/');
  const base = lastSlash >= 0 ? afterColon.slice(lastSlash + 1) : afterColon;

  return base || 'video';
}

/**
 * Extracts a clean folder display name from a SAF tree URI or file:// path.
 */
export function extractFolderName(uri: string): string {
  const withoutQuery = uri.split('?')[0]?.split('#')[0] ?? uri;
  const trimmed = withoutQuery.replace(/\/+$/, '');
  const decoded = safeDecodeUri(trimmed);

  // Handle "/document/..." suffix if present
  const treePart = decoded.includes('/document/') ? decoded.split('/document/')[0] : decoded;
  const afterColon = treePart.includes(':') ? treePart.slice(treePart.lastIndexOf(':') + 1) : treePart;
  const segments = afterColon.split('/').filter(Boolean);
  const name = segments[segments.length - 1];

  if (!name || name === 'primary' || name === 'home') {
    return 'Selected Folder';
  }
  return name;
}

export function getFileExtension(fileName: string): string {
  const dotIndex = fileName.lastIndexOf('.');
  if (dotIndex <= 0 || dotIndex === fileName.length - 1) {
    return '';
  }
  return fileName.slice(dotIndex).toLowerCase();
}

export function isSupportedVideoFile(fileName: string): boolean {
  if (!fileName || fileName.startsWith('.')) {
    return false;
  }
  return SUPPORTED_VIDEO_EXTENSIONS.has(getFileExtension(fileName));
}

export function formatVideoTitle(fileName: string): string {
  const ext = getFileExtension(fileName);
  const withoutExt = ext ? fileName.slice(0, -ext.length) : fileName;
  const cleaned = withoutExt.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned || fileName;
}

/**
 * Fast, unbiased Fisher-Yates shuffle. Optionally keeps the current active item at index 0.
 */
export function shuffleVideos<T extends { id: string }>(items: T[], keepFirstId?: string): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }

  if (keepFirstId) {
    const foundIdx = copy.findIndex((item) => item.id === keepFirstId);
    if (foundIdx > 0) {
      const [current] = copy.splice(foundIdx, 1);
      copy.unshift(current);
    }
  }

  return copy;
}

export function formatRelativeTime(timestamp: number | null): string {
  if (!timestamp) return 'Not scanned yet';
  const diffMs = Date.now() - timestamp;
  const diffSec = Math.max(0, Math.floor(diffMs / 1000));

  if (diffSec < 15) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;

  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;

  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `${diffHrs}h ago`;

  const diffDays = Math.floor(diffHrs / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 30) return `${diffDays}d ago`;

  const date = new Date(timestamp);
  return date.toLocaleDateString();
}

export function formatVideoCount(count: number): string {
  if (count === 1) return '1 video';
  return `${count.toLocaleString()} videos`;
}

export function isPickerCancelledError(error: unknown): boolean {
  if (!error) return false;
  const message =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === 'string'
        ? error
        : JSON.stringify(error);
  const lower = message.toLowerCase();
  return lower.includes('cancel') || lower.includes('dismiss');
}

export function compareNaturalNames(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}
