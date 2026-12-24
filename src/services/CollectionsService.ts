import AsyncStorage from '@react-native-async-storage/async-storage';
import type {
  CollectionVideoRef,
  ResolvedCollectionVideo,
  VideoAccessCheckResult,
  VideoCollection,
  VideoItem,
} from '../types/video';

export const COLLECTIONS_STORAGE_KEY = '@reelflow/collections_v1';
export const MAX_COLLECTION_NAME_LENGTH = 60;

export type CollectionMutationResult =
  | { ok: true; collections: VideoCollection[]; collection?: VideoCollection }
  | { ok: false; reason: 'empty_name' | 'name_too_long' | 'duplicate_name' | 'not_found'; message: string };

function generateCollectionId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `col_${Date.now().toString(36)}_${rand}`;
}

export function normalizeCollectionName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

export function validateCollectionName(
  rawName: string,
  existing: VideoCollection[],
  ignoreId?: string
): { ok: true; name: string } | { ok: false; reason: 'empty_name' | 'name_too_long' | 'duplicate_name'; message: string } {
  const name = normalizeCollectionName(rawName);
  if (!name) {
    return {
      ok: false,
      reason: 'empty_name',
      message: 'Please enter a collection name.',
    };
  }
  if (name.length > MAX_COLLECTION_NAME_LENGTH) {
    return {
      ok: false,
      reason: 'name_too_long',
      message: `Collection name must be ${MAX_COLLECTION_NAME_LENGTH} characters or fewer.`,
    };
  }
  const lower = name.toLowerCase();
  const duplicate = existing.some(
    (col) => col.id !== ignoreId && col.name.trim().toLowerCase() === lower
  );
  if (duplicate) {
    return {
      ok: false,
      reason: 'duplicate_name',
      message: `A collection named "${name}" already exists.`,
    };
  }
  return { ok: true, name };
}

export function videoItemToCollectionRef(
  video: VideoItem,
  sourceFolderUri?: string | null,
  addedAt: number = Date.now()
): CollectionVideoRef {
  return {
    id: video.id,
    uri: video.uri,
    name: video.name,
    displayName: video.displayName,
    extension: video.extension,
    mimeType: video.mimeType ?? null,
    size: typeof video.size === 'number' ? video.size : null,
    sourceFolderUri: sourceFolderUri ?? video.sourceFolderUri ?? null,
    addedAt,
  };
}

export function createCollectionEntry(
  collections: VideoCollection[],
  rawName: string,
  now: number = Date.now()
): CollectionMutationResult {
  const check = validateCollectionName(rawName, collections);
  if (!check.ok) {
    return check;
  }
  const created: VideoCollection = {
    id: generateCollectionId(),
    name: check.name,
    createdAt: now,
    updatedAt: now,
    items: [],
  };
  return {
    ok: true,
    collection: created,
    collections: [...collections, created],
  };
}

export function renameCollectionEntry(
  collections: VideoCollection[],
  collectionId: string,
  rawName: string,
  now: number = Date.now()
): CollectionMutationResult {
  const target = collections.find((c) => c.id === collectionId);
  if (!target) {
    return {
      ok: false,
      reason: 'not_found',
      message: 'Collection not found.',
    };
  }
  const check = validateCollectionName(rawName, collections, collectionId);
  if (!check.ok) {
    return check;
  }
  const updatedCollection: VideoCollection = {
    ...target,
    name: check.name,
    updatedAt: now,
  };
  return {
    ok: true,
    collection: updatedCollection,
    collections: collections.map((c) => (c.id === collectionId ? updatedCollection : c)),
  };
}

export function deleteCollectionEntry(
  collections: VideoCollection[],
  collectionId: string
): VideoCollection[] {
  return collections.filter((c) => c.id !== collectionId);
}

export function addVideoRefToCollection(
  collections: VideoCollection[],
  collectionId: string,
  video: VideoItem,
  sourceFolderUri?: string | null,
  now: number = Date.now()
): VideoCollection[] {
  return collections.map((col) => {
    if (col.id !== collectionId) return col;
    if (col.items.some((item) => item.id === video.id || item.uri === video.uri)) {
      return col;
    }
    const ref = videoItemToCollectionRef(video, sourceFolderUri, now);
    return {
      ...col,
      updatedAt: now,
      items: [...col.items, ref],
    };
  });
}

export function removeVideoRefFromCollection(
  collections: VideoCollection[],
  collectionId: string,
  videoId: string,
  now: number = Date.now()
): VideoCollection[] {
  return collections.map((col) => {
    if (col.id !== collectionId) return col;
    const nextItems = col.items.filter(
      (item) => item.id !== videoId && item.uri !== videoId
    );
    if (nextItems.length === col.items.length) return col;
    return {
      ...col,
      updatedAt: now,
      items: nextItems,
    };
  });
}

export function removeVideoRefFromAllCollections(
  collections: VideoCollection[],
  videoId: string,
  now: number = Date.now()
): VideoCollection[] {
  let changed = false;
  const next = collections.map((col) => {
    const nextItems = col.items.filter(
      (item) => item.id !== videoId && item.uri !== videoId
    );
    if (nextItems.length === col.items.length) {
      return col;
    }
    changed = true;
    return {
      ...col,
      updatedAt: now,
      items: nextItems,
    };
  });
  return changed ? next : collections;
}

export function toggleVideoInCollectionEntry(
  collections: VideoCollection[],
  collectionId: string,
  video: VideoItem,
  sourceFolderUri?: string | null,
  now: number = Date.now()
): { collections: VideoCollection[]; added: boolean } {
  const target = collections.find((c) => c.id === collectionId);
  if (!target) {
    return { collections, added: false };
  }
  const exists = target.items.some(
    (item) => item.id === video.id || item.uri === video.uri
  );
  if (exists) {
    return {
      collections: removeVideoRefFromCollection(collections, collectionId, video.id, now),
      added: false,
    };
  }
  return {
    collections: addVideoRefToCollection(collections, collectionId, video, sourceFolderUri, now),
    added: true,
  };
}

export function getCollectionIdsContainingVideo(
  collections: VideoCollection[],
  videoId: string
): string[] {
  return collections
    .filter((col) => col.items.some((item) => item.id === videoId || item.uri === videoId))
    .map((col) => col.id);
}

/**
 * Combines stored URI references with the live scanned feed and native SAF access checks
 * without moving, copying, or discarding references silently.
 */
export function resolveCollectionVideos(
  collection: VideoCollection,
  scannedVideosById: Map<string, VideoItem>,
  accessMap: Record<string, VideoAccessCheckResult>
): ResolvedCollectionVideo[] {
  return collection.items.map((ref) => {
    const liveItem = scannedVideosById.get(ref.id) ?? scannedVideosById.get(ref.uri);
    const access = accessMap[ref.uri];

    const status =
      access?.status === 'missing' || access?.status === 'permission_denied'
        ? access.status
        : access?.status === 'available' || liveItem
          ? 'available'
          : 'unknown';

    const canDelete =
      typeof access?.canDelete === 'boolean'
        ? access.canDelete
        : Boolean(liveItem?.canDelete);

    const video: VideoItem = liveItem
      ? {
          ...liveItem,
          name: access?.name || liveItem.name,
          mimeType: access?.mimeType ?? liveItem.mimeType,
          size: typeof access?.size === 'number' ? access.size : liveItem.size,
          sourceFolderUri: liveItem.sourceFolderUri ?? ref.sourceFolderUri ?? null,
          canDelete,
        }
      : {
          id: ref.id,
          uri: ref.uri,
          name: access?.name || ref.name,
          displayName: ref.displayName,
          extension: ref.extension,
          mimeType: access?.mimeType ?? ref.mimeType ?? null,
          size: typeof access?.size === 'number' ? access.size : ref.size ?? null,
          sourceFolderUri: ref.sourceFolderUri ?? null,
          canDelete,
        };

    return {
      ref,
      video,
      status,
      canDelete,
    };
  });
}

function sanitizeStoredCollections(raw: unknown): VideoCollection[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const seenCollectionIds = new Set<string>();
  const result: VideoCollection[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Partial<VideoCollection>;
    if (typeof candidate.id !== 'string' || !candidate.id.trim()) continue;
    if (typeof candidate.name !== 'string' || !candidate.name.trim()) continue;
    if (seenCollectionIds.has(candidate.id)) continue;
    seenCollectionIds.add(candidate.id);

    const rawItems = Array.isArray(candidate.items) ? candidate.items : [];
    const seenVideoIds = new Set<string>();
    const items: CollectionVideoRef[] = [];

    for (const rawRef of rawItems) {
      if (!rawRef || typeof rawRef !== 'object') continue;
      const ref = rawRef as Partial<CollectionVideoRef>;
      const uri = typeof ref.uri === 'string' ? ref.uri.trim() : '';
      const id = typeof ref.id === 'string' && ref.id.trim() ? ref.id.trim() : uri;
      if (!uri || !id || seenVideoIds.has(id)) continue;
      seenVideoIds.add(id);

      items.push({
        id,
        uri,
        name: typeof ref.name === 'string' && ref.name.trim() ? ref.name.trim() : 'video',
        displayName:
          typeof ref.displayName === 'string' && ref.displayName.trim()
            ? ref.displayName.trim()
            : typeof ref.name === 'string' && ref.name.trim()
              ? ref.name.trim()
              : 'Video',
        extension: typeof ref.extension === 'string' ? ref.extension : '',
        mimeType: typeof ref.mimeType === 'string' ? ref.mimeType : null,
        size: typeof ref.size === 'number' && Number.isFinite(ref.size) ? ref.size : null,
        sourceFolderUri:
          typeof ref.sourceFolderUri === 'string' ? ref.sourceFolderUri : null,
        addedAt:
          typeof ref.addedAt === 'number' && Number.isFinite(ref.addedAt)
            ? ref.addedAt
            : Date.now(),
      });
    }

    result.push({
      id: candidate.id,
      name: normalizeCollectionName(candidate.name),
      createdAt:
        typeof candidate.createdAt === 'number' && Number.isFinite(candidate.createdAt)
          ? candidate.createdAt
          : Date.now(),
      updatedAt:
        typeof candidate.updatedAt === 'number' && Number.isFinite(candidate.updatedAt)
          ? candidate.updatedAt
          : Date.now(),
      items,
    });
  }

  return result;
}

/**
 * Local-only AsyncStorage persistence for ReelFlow custom video collections.
 * Stores content URI references only — never moves, copies, uploads, or syncs video files.
 */
export const CollectionsService = {
  async loadCollections(): Promise<VideoCollection[]> {
    try {
      const raw = await AsyncStorage.getItem(COLLECTIONS_STORAGE_KEY);
      if (!raw) return [];
      const parsed: unknown = JSON.parse(raw);
      return sanitizeStoredCollections(parsed);
    } catch {
      return [];
    }
  },

  async saveCollections(collections: VideoCollection[]): Promise<void> {
    try {
      await AsyncStorage.setItem(COLLECTIONS_STORAGE_KEY, JSON.stringify(collections));
    } catch {
      // Ignore transient storage write errors gracefully
    }
  },
};
