import AsyncStorage from '@react-native-async-storage/async-storage';
import type { FolderPreferences } from '../types/video';

const STORAGE_KEYS = {
  folderUri: '@reelflow/folder_uri',
  folderName: '@reelflow/folder_name',
  lastScannedAt: '@reelflow/last_scanned_at',
  lastVideoCount: '@reelflow/last_video_count',
  shuffled: '@reelflow/shuffled',
  lastIndex: '@reelflow/last_index',
  muted: '@reelflow/muted',
} as const;

const LEGACY_KEYS = {
  folderUri: '@saveflow/folder_uri',
  folderName: '@saveflow/folder_name',
  lastScannedAt: '@saveflow/last_scanned_at',
  lastVideoCount: '@saveflow/last_video_count',
  shuffled: '@saveflow/shuffled',
  lastIndex: '@saveflow/last_index',
  muted: '@saveflow/muted',
} as const;

export const DEFAULT_PREFERENCES: FolderPreferences = {
  folderUri: null,
  folderName: null,
  lastScannedAt: null,
  lastVideoCount: 0,
  shuffled: false,
  lastIndex: 0,
  muted: false,
};

/**
 * Local-only AsyncStorage persistence for folder reference and playback preferences.
 * Never stores, copies, or transmits video data.
 */
export const StorageService = {
  async loadPreferences(): Promise<FolderPreferences> {
    try {
      const entries = await AsyncStorage.multiGet([
        STORAGE_KEYS.folderUri,
        STORAGE_KEYS.folderName,
        STORAGE_KEYS.lastScannedAt,
        STORAGE_KEYS.lastVideoCount,
        STORAGE_KEYS.shuffled,
        STORAGE_KEYS.lastIndex,
        STORAGE_KEYS.muted,
        LEGACY_KEYS.folderUri,
        LEGACY_KEYS.folderName,
        LEGACY_KEYS.lastScannedAt,
        LEGACY_KEYS.lastVideoCount,
        LEGACY_KEYS.shuffled,
        LEGACY_KEYS.lastIndex,
        LEGACY_KEYS.muted,
      ]);

      const map = new Map<string, string | null>(entries);
      const getWithLegacy = (key: keyof typeof STORAGE_KEYS) =>
        map.get(STORAGE_KEYS[key]) ?? map.get(LEGACY_KEYS[key]) ?? null;

      const scannedRaw = getWithLegacy('lastScannedAt');
      const countRaw = getWithLegacy('lastVideoCount');
      const indexRaw = getWithLegacy('lastIndex');

      return {
        folderUri: getWithLegacy('folderUri'),
        folderName: getWithLegacy('folderName'),
        lastScannedAt: scannedRaw ? Number(scannedRaw) || null : null,
        lastVideoCount: countRaw ? Math.max(0, Number(countRaw) || 0) : 0,
        shuffled: getWithLegacy('shuffled') === 'true',
        lastIndex: indexRaw ? Math.max(0, Number(indexRaw) || 0) : 0,
        muted: getWithLegacy('muted') === 'true',
      };
    } catch {
      return { ...DEFAULT_PREFERENCES };
    }
  },

  async saveFolderMetadata(folderUri: string, folderName: string, videoCount: number, scannedAt: number): Promise<void> {
    try {
      await AsyncStorage.multiSet([
        [STORAGE_KEYS.folderUri, folderUri],
        [STORAGE_KEYS.folderName, folderName],
        [STORAGE_KEYS.lastVideoCount, String(videoCount)],
        [STORAGE_KEYS.lastScannedAt, String(scannedAt)],
      ]);
    } catch {
      // Ignore storage write errors gracefully
    }
  },

  async saveShuffled(shuffled: boolean): Promise<void> {
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.shuffled, shuffled ? 'true' : 'false');
    } catch {
      // Ignore storage write errors gracefully
    }
  },

  async saveLastIndex(index: number): Promise<void> {
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.lastIndex, String(Math.max(0, Math.floor(index))));
    } catch {
      // Ignore storage write errors gracefully
    }
  },

  async saveMuted(muted: boolean): Promise<void> {
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.muted, muted ? 'true' : 'false');
    } catch {
      // Ignore storage write errors gracefully
    }
  },

  async clearFolder(): Promise<void> {
    try {
      await AsyncStorage.multiRemove([
        STORAGE_KEYS.folderUri,
        STORAGE_KEYS.folderName,
        STORAGE_KEYS.lastScannedAt,
        STORAGE_KEYS.lastVideoCount,
        STORAGE_KEYS.lastIndex,
        LEGACY_KEYS.folderUri,
        LEGACY_KEYS.folderName,
        LEGACY_KEYS.lastScannedAt,
        LEGACY_KEYS.lastVideoCount,
        LEGACY_KEYS.lastIndex,
      ]);
    } catch {
      // Ignore storage errors gracefully
    }
  },
};
