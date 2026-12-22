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
}

export interface NativeSafScanResult {
  folderUri: string;
  folderName: string | null;
  rootDocId: string;
  isTreeUri: boolean;
  hasReadPermission: boolean;
  directoriesVisited: number;
  documentsDiscovered: number;
  queryErrors: number;
  truncated: boolean;
  entries: NativeSafFileEntry[];
}

interface ReelFlowSafNativeModule {
  pickDirectoryAsync(initialUri?: string | null): Promise<NativeSafPickedDirectory | null>;
  getPermissionStatusAsync(uri: string): Promise<NativeSafPermissionStatus>;
  scanDirectoryAsync(
    uri: string,
    maxDepth: number,
    maxEntries: number
  ): Promise<NativeSafScanResult>;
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
