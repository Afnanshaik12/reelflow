import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

export interface NativeSafPickedDirectory {
  uri: string;
  displayName: string | null;
  hasReadPermission: boolean;
  hasWritePermission: boolean;
  takePermissionError: string | null;
  isTreeUri: boolean;
  persistedCount: number;
}

export interface NativeSafPermissionStatus {
  uri: string;
  hasReadPermission: boolean;
  hasWritePermission: boolean;
  isTreeUri: boolean;
  persistedTime: number;
  totalPersistedCount: number;
}

export interface NativeSafFileEntry {
  uri: string;
  docId: string;
  name: string;
  mimeType: string | null;
  size: number;
  depth: number;
  flags?: number;
  supportsDelete?: boolean;
}

export interface NativeSafScanResult {
  folderUri: string;
  folderName: string | null;
  rootDocId: string;
  isTreeUri: boolean;
  hasReadPermission: boolean;
  hasWritePermission?: boolean;
  directoriesVisited: number;
  documentsDiscovered: number;
  queryErrors: number;
  truncated: boolean;
  entries: NativeSafFileEntry[];
}

export type NativeSafDeleteStatus =
  | 'deleted'
  | 'cancelled'
  | 'permission_required'
  | 'unsupported'
  | 'not_found'
  | 'failed';

export interface NativeSafDeleteResult {
  status: NativeSafDeleteStatus;
  uri: string;
  message: string;
}

export type NativeSafDocumentAccessStatus =
  | 'available'
  | 'missing'
  | 'permission_denied'
  | 'unknown';

export interface NativeSafDocumentAccessEntry {
  uri: string;
  status: NativeSafDocumentAccessStatus;
  name: string | null;
  mimeType: string | null;
  size: number;
  lastModified?: number;
  canDelete: boolean;
  hasReadPermission: boolean;
  hasWritePermission: boolean;
}

export type NativeSafHashStatus = 'ok' | 'cancelled' | 'missing' | 'permission_denied' | 'error';

export interface NativeSafHashResult {
  uri: string;
  status: NativeSafHashStatus;
  hash: string | null;
  bytesRead: number;
  error: string | null;
}

export interface NativeSafVideoMetadata {
  uri: string;
  width: number;
  height: number;
  durationMs: number;
  thumbnailUri: string | null;
}

export type NativeSafShareStatus =
  | 'opened'
  | 'missing'
  | 'permission_denied'
  | 'unsupported'
  | 'failed';

export interface NativeSafShareResult {
  status: NativeSafShareStatus;
  usedTempCopy: boolean;
  message: string;
}

interface ReelFlowSafNativeModule {
  pickDirectoryAsync(initialUri?: string | null): Promise<NativeSafPickedDirectory | null>;
  getPermissionStatusAsync(uri: string): Promise<NativeSafPermissionStatus>;
  scanDirectoryAsync(
    uri: string,
    maxDepth: number,
    maxEntries: number
  ): Promise<NativeSafScanResult>;
  deleteDocumentAsync(uri: string): Promise<NativeSafDeleteResult>;
  checkDocumentsAccessAsync(uris: string[]): Promise<NativeSafDocumentAccessEntry[]>;
  resetDuplicateScanCancel(): Promise<void>;
  cancelDuplicateScan(): Promise<void>;
  hashDocumentSha256Async(uri: string): Promise<NativeSafHashResult>;
  extractVideoMetadataAsync(uri: string, cacheKey: string): Promise<NativeSafVideoMetadata>;
  shareVideoAsync(
    uri: string,
    mimeType?: string | null,
    displayName?: string | null
  ): Promise<NativeSafShareResult>;
  cleanupShareCacheAsync(): Promise<void>;
}

const nativeModule =
  Platform.OS === 'android'
    ? requireOptionalNativeModule<ReelFlowSafNativeModule>('ReelFlowSaf')
    : null;

export function isNativeSafAvailable(): boolean {
  return nativeModule !== null;
}

export async function nativePickDirectoryAsync(
  initialUri?: string | null
): Promise<NativeSafPickedDirectory | null> {
  if (!nativeModule) return null;
  return nativeModule.pickDirectoryAsync(initialUri ?? null);
}

export async function nativeGetPermissionStatusAsync(
  uri: string
): Promise<NativeSafPermissionStatus | null> {
  if (!nativeModule) return null;
  return nativeModule.getPermissionStatusAsync(uri);
}

export async function nativeScanDirectoryAsync(
  uri: string,
  maxDepth = 5,
  maxEntries = 15000
): Promise<NativeSafScanResult | null> {
  if (!nativeModule) return null;
  return nativeModule.scanDirectoryAsync(uri, maxDepth, maxEntries);
}

export async function nativeDeleteDocumentAsync(
  uri: string
): Promise<NativeSafDeleteResult | null> {
  if (!nativeModule || typeof nativeModule.deleteDocumentAsync !== 'function') {
    return null;
  }
  return nativeModule.deleteDocumentAsync(uri);
}

export async function nativeCheckDocumentsAccessAsync(
  uris: string[]
): Promise<NativeSafDocumentAccessEntry[] | null> {
  if (!nativeModule || typeof nativeModule.checkDocumentsAccessAsync !== 'function') {
    return null;
  }
  return nativeModule.checkDocumentsAccessAsync(uris);
}

export async function nativeResetDuplicateScanCancel(): Promise<void> {
  if (!nativeModule || typeof nativeModule.resetDuplicateScanCancel !== 'function') {
    return;
  }
  await nativeModule.resetDuplicateScanCancel();
}

export async function nativeCancelDuplicateScan(): Promise<void> {
  if (!nativeModule || typeof nativeModule.cancelDuplicateScan !== 'function') {
    return;
  }
  await nativeModule.cancelDuplicateScan();
}

export async function nativeHashDocumentSha256Async(
  uri: string
): Promise<NativeSafHashResult | null> {
  if (!nativeModule || typeof nativeModule.hashDocumentSha256Async !== 'function') {
    return null;
  }
  return nativeModule.hashDocumentSha256Async(uri);
}

export async function nativeExtractVideoMetadataAsync(
  uri: string,
  cacheKey: string
): Promise<NativeSafVideoMetadata | null> {
  if (!nativeModule || typeof nativeModule.extractVideoMetadataAsync !== 'function') {
    return null;
  }
  return nativeModule.extractVideoMetadataAsync(uri, cacheKey);
}

export async function nativeShareVideoAsync(
  uri: string,
  mimeType?: string | null,
  displayName?: string | null
): Promise<NativeSafShareResult | null> {
  if (!nativeModule || typeof nativeModule.shareVideoAsync !== 'function') {
    return null;
  }
  return nativeModule.shareVideoAsync(uri, mimeType ?? null, displayName ?? null);
}

export async function nativeCleanupShareCacheAsync(): Promise<void> {
  if (!nativeModule || typeof nativeModule.cleanupShareCacheAsync !== 'function') {
    return;
  }
  await nativeModule.cleanupShareCacheAsync();
}
