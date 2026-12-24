import { useCallback, useEffect, useRef, useState } from 'react';
import {
  addVideoRefToCollection,
  type CollectionMutationResult,
  CollectionsService,
  createCollectionEntry,
  deleteCollectionEntry,
  getCollectionIdsContainingVideo,
  removeVideoRefFromAllCollections,
  removeVideoRefFromCollection,
  renameCollectionEntry,
  resolveCollectionVideos,
  toggleVideoInCollectionEntry,
} from '../services/CollectionsService';
import { checkCollectionVideosAccess } from '../services/VideoDeletionService';
import type {
  ResolvedCollectionVideo,
  VideoAccessCheckResult,
  VideoCollection,
  VideoItem,
} from '../types/video';

export interface CollectionsState {
  collections: VideoCollection[];
  isHydratingCollections: boolean;
  accessMap: Record<string, VideoAccessCheckResult>;
  validatingCollectionIds: Record<string, boolean>;
  createCollection: (name: string) => CollectionMutationResult;
  renameCollection: (collectionId: string, name: string) => CollectionMutationResult;
  deleteCollection: (collectionId: string) => void;
  addVideoToCollection: (
    collectionId: string,
    video: VideoItem,
    sourceFolderUri?: string | null
  ) => void;
  removeVideoFromCollection: (collectionId: string, videoId: string) => void;
  toggleVideoInCollection: (
    collectionId: string,
    video: VideoItem,
    sourceFolderUri?: string | null
  ) => boolean;
  removeVideoFromAllCollections: (videoId: string) => void;
  getCollectionById: (collectionId: string) => VideoCollection | undefined;
  getCollectionIdsForVideo: (videoId: string) => string[];
  revalidateCollection: (
    collectionId: string
  ) => Promise<Record<string, VideoAccessCheckResult>>;
  resolveCollection: (
    collectionId: string,
    scannedVideosById: Map<string, VideoItem>
  ) => ResolvedCollectionVideo[];
}

export function useCollections(): CollectionsState {
  const [collections, setCollections] = useState<VideoCollection[]>([]);
  const [isHydratingCollections, setIsHydratingCollections] = useState(true);
  const [accessMap, setAccessMap] = useState<Record<string, VideoAccessCheckResult>>({});
  const [validatingCollectionIds, setValidatingCollectionIds] = useState<
    Record<string, boolean>
  >({});

  const collectionsRef = useRef<VideoCollection[]>([]);
  collectionsRef.current = collections;

  useEffect(() => {
    let mounted = true;
    (async () => {
      const loaded = await CollectionsService.loadCollections();
      if (!mounted) return;
      collectionsRef.current = loaded;
      setCollections(loaded);
      setIsHydratingCollections(false);
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const commit = useCallback((next: VideoCollection[]) => {
    collectionsRef.current = next;
    setCollections(next);
    void CollectionsService.saveCollections(next);
  }, []);

  const createCollection = useCallback(
    (name: string): CollectionMutationResult => {
      const result = createCollectionEntry(collectionsRef.current, name);
      if (result.ok) {
        commit(result.collections);
      }
      return result;
    },
    [commit]
  );

  const renameCollection = useCallback(
    (collectionId: string, name: string): CollectionMutationResult => {
      const result = renameCollectionEntry(collectionsRef.current, collectionId, name);
      if (result.ok) {
        commit(result.collections);
      }
      return result;
    },
    [commit]
  );

  const deleteCollection = useCallback(
    (collectionId: string) => {
      const next = deleteCollectionEntry(collectionsRef.current, collectionId);
      commit(next);
    },
    [commit]
  );

  const addVideoToCollection = useCallback(
    (collectionId: string, video: VideoItem, sourceFolderUri?: string | null) => {
      const next = addVideoRefToCollection(
        collectionsRef.current,
        collectionId,
        video,
        sourceFolderUri
      );
      commit(next);
    },
    [commit]
  );

  const removeVideoFromCollection = useCallback(
    (collectionId: string, videoId: string) => {
      const next = removeVideoRefFromCollection(
        collectionsRef.current,
        collectionId,
        videoId
      );
      commit(next);
    },
    [commit]
  );

  const toggleVideoInCollection = useCallback(
    (
      collectionId: string,
      video: VideoItem,
      sourceFolderUri?: string | null
    ): boolean => {
      const { collections: next, added } = toggleVideoInCollectionEntry(
        collectionsRef.current,
        collectionId,
        video,
        sourceFolderUri
      );
      commit(next);
      return added;
    },
    [commit]
  );

  const removeVideoFromAllCollections = useCallback(
    (videoId: string) => {
      const next = removeVideoRefFromAllCollections(collectionsRef.current, videoId);
      if (next !== collectionsRef.current) {
        commit(next);
      }
      setAccessMap((prev) => {
        if (!(videoId in prev)) return prev;
        const copy = { ...prev };
        delete copy[videoId];
        return copy;
      });
    },
    [commit]
  );

  const getCollectionById = useCallback(
    (collectionId: string) =>
      collectionsRef.current.find((c) => c.id === collectionId),
    []
  );

  const getCollectionIdsForVideo = useCallback(
    (videoId: string) => getCollectionIdsContainingVideo(collections, videoId),
    [collections]
  );

  const revalidateCollection = useCallback(
    async (collectionId: string): Promise<Record<string, VideoAccessCheckResult>> => {
      const target = collectionsRef.current.find((c) => c.id === collectionId);
      if (!target || target.items.length === 0) {
        return {};
      }
      setValidatingCollectionIds((prev) => ({ ...prev, [collectionId]: true }));
      try {
        const checked = await checkCollectionVideosAccess(target.items);
        setAccessMap((prev) => ({ ...prev, ...checked }));
        return checked;
      } finally {
        setValidatingCollectionIds((prev) => {
          const copy = { ...prev };
          delete copy[collectionId];
          return copy;
        });
      }
    },
    []
  );

  const resolveCollection = useCallback(
    (
      collectionId: string,
      scannedVideosById: Map<string, VideoItem>
    ): ResolvedCollectionVideo[] => {
      const target = collections.find((c) => c.id === collectionId);
      if (!target) return [];
      return resolveCollectionVideos(target, scannedVideosById, accessMap);
    },
    [collections, accessMap]
  );

  return {
    collections,
    isHydratingCollections,
    accessMap,
    validatingCollectionIds,
    createCollection,
    renameCollection,
    deleteCollection,
    addVideoToCollection,
    removeVideoFromCollection,
    toggleVideoInCollection,
    removeVideoFromAllCollections,
    getCollectionById,
    getCollectionIdsForVideo,
    revalidateCollection,
    resolveCollection,
  };
}
