export interface VideoItem {
  /** Stable unique identifier derived from document URI */
  id: string;
  /** Android SAF content:// URI or local file:// URI */
  uri: string;
  /** Real display name from SAF COLUMN_DISPLAY_NAME or decoded URI */
  name: string;
  /** Friendly cleaned title without extension */
  displayName: string;
  /** Lowercase extension including dot (e.g. ".mp4") or empty when detected via MIME only */
  extension: string;
  /** MIME type reported by Android ContentProvider when available */
  mimeType?: string | null;
  /** File size in bytes when reported by Android ContentProvider */
  size?: number | null;
}

export interface FolderPreferences {
  folderUri: string | null;
  folderName: string | null;
  lastScannedAt: number | null;
  lastVideoCount: number;
  shuffled: boolean;
  lastIndex: number;
  muted: boolean;
}

export interface ScanDiagnostics {
  folderUri: string;
  folderName: string;
  usedNativeSaf: boolean;
  isTreeUri: boolean;
  hasReadPermission: boolean;
  directoriesVisited: number;
  documentsDiscovered: number;
  validVideos: number;
  matchedByMime: number;
  matchedByExtension: number;
  skippedCount: number;
  queryErrors: number;
  truncated: boolean;
  rejectionReasons: Record<string, number>;
  sampleRejected: string[];
  scannedAt: number;
}

export interface FolderScanResult {
  folderUri: string;
  folderName: string;
  videos: VideoItem[];
  scannedAt: number;
  totalEntries: number;
  skippedCount: number;
  truncated: boolean;
  diagnostics: ScanDiagnostics;
}

export type FolderErrorCode =
  | 'permission_revoked'
  | 'folder_missing'
  | 'cancelled'
  | 'unsupported_platform'
  | 'unknown';

export class FolderAccessError extends Error {
  readonly code: FolderErrorCode;

  constructor(code: FolderErrorCode, message: string) {
    super(message);
    this.name = 'FolderAccessError';
    this.code = code;
  }
}

export type RootStackParamList = {
  Home: undefined;
  Reels: { initialIndex?: number } | undefined;
  Settings: undefined;
};
