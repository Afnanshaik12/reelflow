export interface VideoItem {
  /** Stable unique identifier derived from document URI */
  id: string;
  /** Android SAF content:// URI or local file:// URI */
  uri: string;
  /** Raw decoded filename (e.g. "reel_001.mp4") */
  name: string;
  /** Friendly cleaned title without extension */
  displayName: string;
  /** Lowercase extension including dot (e.g. ".mp4") */
  extension: string;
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

export interface FolderScanResult {
  folderUri: string;
  folderName: string;
  videos: VideoItem[];
  scannedAt: number;
  totalEntries: number;
  skippedCount: number;
  truncated: boolean;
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
