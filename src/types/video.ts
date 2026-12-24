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
  /** Parent SAF folder URI when discovered via a tree scan */
  sourceFolderUri?: string | null;
  /** Whether the provider reports FLAG_SUPPORTS_DELETE and tree has write permission */
  canDelete?: boolean;
}

export interface CollectionVideoRef {
  /** Stable ID matching VideoItem.id (content:// URI) */
  id: string;
  /** Original Android SAF content:// URI or local file:// URI */
  uri: string;
  /** Snapshot display name so unavailable references remain identifiable */
  name: string;
  /** Cleaned display title without extension */
  displayName: string;
  /** Lowercase extension including dot */
  extension: string;
  /** MIME type snapshot */
  mimeType?: string | null;
  /** File size snapshot in bytes */
  size?: number | null;
  /** Parent SAF folder tree URI when known */
  sourceFolderUri?: string | null;
  /** Timestamp when the video reference was added to the collection */
  addedAt: number;
}

export interface VideoCollection {
  /** Stable unique identifier (unchanged across renames) */
  id: string;
  /** User-defined collection name */
  name: string;
  /** Creation timestamp (ms) */
  createdAt: number;
  /** Last modified timestamp (ms) */
  updatedAt: number;
  /** URI references to videos (files are never moved or copied) */
  items: CollectionVideoRef[];
}

export type VideoAccessStatus =
  | 'available'
  | 'missing'
  | 'permission_denied'
  | 'unknown';

export interface VideoAccessCheckResult {
  uri: string;
  status: VideoAccessStatus;
  name?: string | null;
  mimeType?: string | null;
  size?: number | null;
  canDelete?: boolean;
  hasReadPermission?: boolean;
  hasWritePermission?: boolean;
}

export interface ResolvedCollectionVideo {
  ref: CollectionVideoRef;
  video: VideoItem;
  status: VideoAccessStatus;
  canDelete: boolean;
}

export type DeleteVideoStatus =
  | 'deleted'
  | 'cancelled'
  | 'permission_required'
  | 'unsupported'
  | 'not_found'
  | 'failed';

export interface DeleteVideoResult {
  status: DeleteVideoStatus;
  uri: string;
  message: string;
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
  Reels:
    | { initialIndex?: number; collectionId?: string; previewVideo?: VideoItem }
    | undefined;
  Collections: undefined;
  CollectionDetail: { collectionId: string };
  DuplicateDetector: undefined;
  Settings: undefined;
};
