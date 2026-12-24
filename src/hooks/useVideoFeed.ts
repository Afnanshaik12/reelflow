import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FolderAccessError,
  type FolderErrorCode,
  type ScanDiagnostics,
  type VideoItem,
} from '../types/video';
import { StorageService } from '../services/StorageService';
import { pickVideoFolder, scanVideoFolder } from '../services/VideoScanner';
import { shuffleVideos } from '../utils/videoUtils';

export interface VideoFeedState {
  videos: VideoItem[];
  rawCount: number;
  activeIndex: number;
  folderUri: string | null;
  folderName: string | null;
  lastScannedAt: number | null;
  shuffled: boolean;
  muted: boolean;
  isHydrating: boolean;
  isScanning: boolean;
  isPickingFolder: boolean;
  truncated: boolean;
  diagnostics: ScanDiagnostics | null;
  error: string | null;
  errorCode: FolderErrorCode | null;
  pickFolder: () => Promise<{ ok: boolean; count: number }>;
  rescanFolder: () => Promise<{ ok: boolean; count: number }>;
  toggleShuffle: () => void;
  toggleMute: () => void;
  setActiveIndex: (index: number) => void;
  removeVideoById: (videoId: string) => void;
  clearFolder: () => Promise<void>;
  dismissError: () => void;
}

export function useVideoFeed(): VideoFeedState {
  const [orderedVideos, setOrderedVideos] = useState<VideoItem[]>([]);
  const [shuffledOrder, setShuffledOrder] = useState<VideoItem[]>([]);
  const [activeIndex, setActiveIndexState] = useState(0);

  const [folderUri, setFolderUri] = useState<string | null>(null);
  const [folderName, setFolderName] = useState<string | null>(null);
  const [lastScannedAt, setLastScannedAt] = useState<number | null>(null);
  const [shuffled, setShuffled] = useState(false);
  const [muted, setMuted] = useState(false);
  const [truncated, setTruncated] = useState(false);
  const [diagnostics, setDiagnostics] = useState<ScanDiagnostics | null>(null);

  const [isHydrating, setIsHydrating] = useState(true);
  const [isScanning, setIsScanning] = useState(false);
  const [isPickingFolder, setIsPickingFolder] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<FolderErrorCode | null>(null);

  const persistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeIndexRef = useRef(0);
  const shuffledRef = useRef(false);
  const orderedVideosRef = useRef<VideoItem[]>([]);
  const shuffledOrderRef = useRef<VideoItem[]>([]);
  const scanGenerationRef = useRef(0);

  shuffledRef.current = shuffled;
  activeIndexRef.current = activeIndex;
  orderedVideosRef.current = orderedVideos;
  shuffledOrderRef.current = shuffledOrder;

  const videos = useMemo(
    () => (shuffled ? shuffledOrder : orderedVideos),
    [shuffled, shuffledOrder, orderedVideos]
  );

  const applyScannedVideos = useCallback(
    (
      nextVideos: VideoItem[],
      shouldShuffle: boolean,
      preferredIndex: number,
      keepId?: string
    ) => {
      setOrderedVideos(nextVideos);
      const nextShuffled = shouldShuffle
        ? shuffleVideos(nextVideos, keepId)
        : nextVideos;
      setShuffledOrder(nextShuffled);

      if (nextVideos.length === 0) {
        setActiveIndexState(0);
        activeIndexRef.current = 0;
        return;
      }

      if (keepId) {
        const list = shouldShuffle ? nextShuffled : nextVideos;
        const found = list.findIndex((item) => item.id === keepId);
        const target = found >= 0 ? found : Math.min(preferredIndex, list.length - 1);
        setActiveIndexState(Math.max(0, target));
        activeIndexRef.current = Math.max(0, target);
      } else {
        const clamped = Math.max(0, Math.min(preferredIndex, nextVideos.length - 1));
        setActiveIndexState(clamped);
        activeIndexRef.current = clamped;
      }
    },
    []
  );

  const runScan = useCallback(
    async (
      uri: string,
      options: { preferredIndex?: number; preserveCurrent?: boolean } = {}
    ): Promise<{ ok: boolean; count: number }> => {
      const generation = ++scanGenerationRef.current;
      setIsScanning(true);
      setError(null);
      setErrorCode(null);

      try {
        const result = await scanVideoFolder(uri);
        if (generation !== scanGenerationRef.current) {
          return { ok: false, count: 0 };
        }

        const currentList = shuffledRef.current
          ? shuffledOrderRef.current
          : orderedVideosRef.current;
        const keepId = options.preserveCurrent
          ? currentList[activeIndexRef.current]?.id
          : undefined;

        setFolderUri(result.folderUri);
        setFolderName(result.folderName);
        setLastScannedAt(result.scannedAt);
        setTruncated(result.truncated);
        setDiagnostics(result.diagnostics);
        applyScannedVideos(
          result.videos,
          shuffledRef.current,
          options.preferredIndex ?? 0,
          keepId
        );

        await StorageService.saveFolderMetadata(
          result.folderUri,
          result.folderName,
          result.videos.length,
          result.scannedAt
        );

        return { ok: true, count: result.videos.length };
      } catch (err) {
        if (generation !== scanGenerationRef.current) {
          return { ok: false, count: 0 };
        }

        if (err instanceof FolderAccessError) {
          setError(err.message);
          setErrorCode(err.code);
        } else {
          setError('Could not read videos from this folder.');
          setErrorCode('unknown');
        }
        return { ok: false, count: 0 };
      } finally {
        if (generation === scanGenerationRef.current) {
          setIsScanning(false);
        }
      }
    },
    [applyScannedVideos]
  );

  // Hydrate persisted folder & preferences once on mount
  useEffect(() => {
    let mounted = true;
    (async () => {
      const prefs = await StorageService.loadPreferences();
      if (!mounted) return;

      setShuffled(prefs.shuffled);
      shuffledRef.current = prefs.shuffled;
      setMuted(prefs.muted);
      setFolderUri(prefs.folderUri);
      setFolderName(prefs.folderName);
      setLastScannedAt(prefs.lastScannedAt);
      setActiveIndexState(prefs.lastIndex);
      activeIndexRef.current = prefs.lastIndex;

      if (prefs.folderUri) {
        await runScan(prefs.folderUri, { preferredIndex: prefs.lastIndex });
      }
      if (mounted) {
        setIsHydrating(false);
      }
    })();

    return () => {
      mounted = false;
      if (persistTimerRef.current) {
        clearTimeout(persistTimerRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pickFolder = useCallback(async (): Promise<{ ok: boolean; count: number }> => {
    setIsPickingFolder(true);
    setError(null);
    setErrorCode(null);

    try {
      const picked = await pickVideoFolder(folderUri);
      if (!picked) {
        return { ok: false, count: 0 };
      }

      setFolderUri(picked.folderUri);
      setFolderName(picked.folderName);
      const result = await runScan(picked.folderUri, { preferredIndex: 0 });
      if (result.ok) {
        await StorageService.saveLastIndex(0);
      }
      return result;
    } catch (err) {
      if (err instanceof FolderAccessError) {
        if (err.code !== 'cancelled') {
          setError(err.message);
          setErrorCode(err.code);
        }
      } else {
        setError('Could not open Android folder picker.');
        setErrorCode('unknown');
      }
      return { ok: false, count: 0 };
    } finally {
      setIsPickingFolder(false);
    }
  }, [folderUri, runScan]);

  const rescanFolder = useCallback(async (): Promise<{ ok: boolean; count: number }> => {
    if (!folderUri) {
      return { ok: false, count: 0 };
    }
    return runScan(folderUri, {
      preferredIndex: activeIndexRef.current,
      preserveCurrent: true,
    });
  }, [folderUri, runScan]);

  const toggleShuffle = useCallback(() => {
    setShuffled((prev) => {
      const next = !prev;
      const currentList = prev ? shuffledOrder : orderedVideos;
      const currentId = currentList[activeIndexRef.current]?.id;

      if (next) {
        const nextOrder = shuffleVideos(orderedVideos, currentId);
        setShuffledOrder(nextOrder);
        setActiveIndexState(0);
        activeIndexRef.current = 0;
        void StorageService.saveLastIndex(0);
      } else if (currentId) {
        const restoredIdx = orderedVideos.findIndex((item) => item.id === currentId);
        const target = restoredIdx >= 0 ? restoredIdx : 0;
        setActiveIndexState(target);
        activeIndexRef.current = target;
        void StorageService.saveLastIndex(target);
      }

      void StorageService.saveShuffled(next);
      return next;
    });
  }, [orderedVideos, shuffledOrder]);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      void StorageService.saveMuted(next);
      return next;
    });
  }, []);

  const setActiveIndex = useCallback((index: number) => {
    const safeIndex = Math.max(0, index);
    if (safeIndex === activeIndexRef.current) {
      return;
    }
    activeIndexRef.current = safeIndex;
    setActiveIndexState(safeIndex);

    if (persistTimerRef.current) {
      clearTimeout(persistTimerRef.current);
    }
    persistTimerRef.current = setTimeout(() => {
      void StorageService.saveLastIndex(safeIndex);
    }, 350);
  }, []);

  const removeVideoById = useCallback((videoId: string) => {
    const nextOrdered = orderedVideosRef.current.filter(
      (item) => item.id !== videoId && item.uri !== videoId
    );
    const nextShuffled = shuffledOrderRef.current.filter(
      (item) => item.id !== videoId && item.uri !== videoId
    );

    if (
      nextOrdered.length === orderedVideosRef.current.length &&
      nextShuffled.length === shuffledOrderRef.current.length
    ) {
      return;
    }

    orderedVideosRef.current = nextOrdered;
    shuffledOrderRef.current = nextShuffled;
    setOrderedVideos(nextOrdered);
    setShuffledOrder(nextShuffled);

    const activeList = shuffledRef.current ? nextShuffled : nextOrdered;
    const clampedIndex =
      activeList.length === 0
        ? 0
        : Math.max(0, Math.min(activeIndexRef.current, activeList.length - 1));
    activeIndexRef.current = clampedIndex;
    setActiveIndexState(clampedIndex);
    void StorageService.saveLastIndex(clampedIndex);

    if (folderUri) {
      void StorageService.saveFolderMetadata(
        folderUri,
        folderName ?? 'Selected Folder',
        nextOrdered.length,
        lastScannedAt ?? Date.now()
      );
    }
  }, [folderUri, folderName, lastScannedAt]);

  const clearFolder = useCallback(async () => {
    scanGenerationRef.current += 1;
    setOrderedVideos([]);
    setShuffledOrder([]);
    setFolderUri(null);
    setFolderName(null);
    setLastScannedAt(null);
    setTruncated(false);
    setDiagnostics(null);
    setActiveIndexState(0);
    activeIndexRef.current = 0;
    setError(null);
    setErrorCode(null);
    await StorageService.clearFolder();
  }, []);

  const dismissError = useCallback(() => {
    setError(null);
    setErrorCode(null);
  }, []);

  return {
    videos,
    rawCount: orderedVideos.length,
    activeIndex,
    folderUri,
    folderName,
    lastScannedAt,
    shuffled,
    muted,
    isHydrating,
    isScanning,
    isPickingFolder,
    truncated,
    diagnostics,
    error,
    errorCode,
    pickFolder,
    rescanFolder,
    toggleShuffle,
    toggleMute,
    setActiveIndex,
    removeVideoById,
    clearFolder,
    dismissError,
  };
}
