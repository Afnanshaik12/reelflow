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
  '.m2ts',
  '.wmv',
  '.flv',
  '.mpeg',
  '.mpg',
  '.ogv',
]);

const DIRECTORY_MIME_TYPE = 'vnd.android.document/directory';

export interface VideoCandidateInput {
  name?: string | null;
  uri: string;
  mimeType?: string | null;
  size?: number | null;
}

export interface VideoClassificationResult {
  accepted: boolean;
  detectedBy?: 'mime' | 'extension' | 'both';
  reason?: string;
  resolvedName: string;
  extension: string;
  normalizedMime: string | null;
}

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

  // Prefer the specific document segment when present (selected subfolder)
  const targetPart = decoded.includes('/document/')
    ? decoded.split('/document/')[1] ?? decoded
    : decoded;
  const afterColon = targetPart.includes(':')
    ? targetPart.slice(targetPart.lastIndexOf(':') + 1)
    : targetPart;
  const segments = afterColon.split('/').filter(Boolean);
  const name = segments[segments.length - 1];

  if (!name || name === 'primary' || name === 'home') {
    return 'Selected Folder';
  }
  return name;
}

export function getFileExtension(fileName: string): string {
  const cleaned = fileName.trim();
  const dotIndex = cleaned.lastIndexOf('.');
  if (dotIndex <= 0 || dotIndex === cleaned.length - 1) {
    return '';
  }
  return cleaned.slice(dotIndex).toLowerCase();
}

export function normalizeMimeType(mimeType?: string | null): string | null {
  if (!mimeType) return null;
  const cleaned = mimeType.split(';')[0]?.trim().toLowerCase() ?? '';
  return cleaned.length > 0 ? cleaned : null;
}

export function isVideoMimeType(mimeType?: string | null): boolean {
  const normalized = normalizeMimeType(mimeType);
  if (!normalized) return false;
  if (normalized === DIRECTORY_MIME_TYPE) return false;
  if (normalized.startsWith('video/')) return true;
  // Some OEM providers report MP4/MKV containers under application/*
  return (
    normalized === 'application/mp4' ||
    normalized === 'application/x-matroska' ||
    normalized === 'application/x-mpegurl'
  );
}

export function isSupportedVideoFile(fileName: string): boolean {
  if (!fileName || fileName.startsWith('.')) {
    return false;
  }
  return SUPPORTED_VIDEO_EXTENSIONS.has(getFileExtension(fileName));
}

/**
 * Classifies a SAF or local file entry using BOTH MIME type and filename/URI extension.
 * Returns structured match metadata or the exact rejection reason for diagnostics.
 */
export function classifyVideoCandidate(input: VideoCandidateInput): VideoClassificationResult {
  const uriName = extractFileName(input.uri);
  const resolvedName = (input.name && input.name.trim()) ? input.name.trim() : uriName;
  const normalizedMime = normalizeMimeType(input.mimeType);

  const nameExt = getFileExtension(resolvedName);
  const uriExt = getFileExtension(uriName);
  const extension = SUPPORTED_VIDEO_EXTENSIONS.has(nameExt) ? nameExt : nameExt || uriExt;

  if (normalizedMime === DIRECTORY_MIME_TYPE) {
    return {
      accepted: false,
      reason: 'is_directory',
      resolvedName,
      extension,
      normalizedMime,
    };
  }

  if (resolvedName.startsWith('.')) {
    return {
      accepted: false,
      reason: 'hidden_file',
      resolvedName,
      extension,
      normalizedMime,
    };
  }

  // Only reject zero-byte files when the provider explicitly reports 0 (null/-1 means unknown)
  if (typeof input.size === 'number' && input.size === 0) {
    return {
      accepted: false,
      reason: 'empty_file_0_bytes',
      resolvedName,
      extension,
      normalizedMime,
    };
  }

  const mimeMatch = isVideoMimeType(normalizedMime);
  const extMatch =
    SUPPORTED_VIDEO_EXTENSIONS.has(nameExt) || SUPPORTED_VIDEO_EXTENSIONS.has(uriExt);

  if (mimeMatch || extMatch) {
    return {
      accepted: true,
      detectedBy: mimeMatch && extMatch ? 'both' : mimeMatch ? 'mime' : 'extension',
      resolvedName,
      extension,
      normalizedMime,
    };
  }

  if (normalizedMime && normalizedMime !== 'application/octet-stream') {
    return {
      accepted: false,
      reason: `non_video_mime:${normalizedMime}`,
      resolvedName,
      extension,
      normalizedMime,
    };
  }

  if (extension) {
    return {
      accepted: false,
      reason: `unsupported_ext:${extension}`,
      resolvedName,
      extension,
      normalizedMime,
    };
  }

  return {
    accepted: false,
    reason: 'no_video_mime_or_ext',
    resolvedName,
    extension: '',
    normalizedMime,
  };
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
