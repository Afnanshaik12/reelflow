import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useIsFocused } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ReelPlayer } from '../components/ReelPlayer';
import { VideoOptionsSheet } from '../components/VideoOptionsSheet';
import { AddToCollectionSheet } from '../components/AddToCollectionSheet';
import { DeleteVideoDialog } from '../components/DeleteVideoDialog';
import { CaptionPreviewSheet } from '../components/CaptionPreviewSheet';
import { useVideoFeedContext } from '../context/VideoFeedContext';
import { useCollectionsContext } from '../context/CollectionsContext';
import { deleteVideoPermanently } from '../services/VideoDeletionService';
import { shareReelVideo } from '../services/VideoSharingService';
import { COLORS } from '../theme/colors';
import type { DeleteVideoResult, RootStackParamList, VideoItem } from '../types/video';

type Props = NativeStackScreenProps<RootStackParamList, 'Reels'>;

const VIEWABILITY_CONFIG = {
  itemVisiblePercentThreshold: 60,
  minimumViewTime: 40,
};

export function ReelsScreen({ navigation, route }: Props) {
  const {
    videos: feedVideos,
    activeIndex: feedActiveIndex,
    setActiveIndex: setFeedActiveIndex,
    folderUri,
    muted,
    toggleMute,
    error,
    pickFolder,
    removeVideoById,
  } = useVideoFeedContext();

  const {
    collections,
    getCollectionIdsForVideo,
    removeVideoFromCollection,
    removeVideoFromAllCollections,
    revalidateCollection,
    resolveCollection,
  } = useCollectionsContext();

  const collectionId = route.params?.collectionId;
  const previewVideo = route.params?.previewVideo;
  const activeCollection = useMemo(
    () => (collectionId ? collections.find((c) => c.id === collectionId) ?? null : null),
    [collectionId, collections]
  );

  const scannedVideosById = useMemo(() => {
    const map = new Map<string, VideoItem>();
    for (const v of feedVideos) {
      map.set(v.id, v);
      map.set(v.uri, v);
    }
    return map;
  }, [feedVideos]);

  const videos = useMemo(() => {
    if (previewVideo) return [previewVideo];
    if (!collectionId) return feedVideos;
    if (!activeCollection) return [];
    return resolveCollection(collectionId, scannedVideosById)
      .filter((entry) => entry.status === 'available' || entry.status === 'unknown')
      .map((entry) => entry.video);
  }, [previewVideo, collectionId, activeCollection, feedVideos, resolveCollection, scannedVideosById]);

  const [collectionActiveIndex, setCollectionActiveIndex] = useState(() =>
    Math.max(0, route.params?.initialIndex ?? 0)
  );

  const activeIndex = previewVideo ? 0 : collectionId ? collectionActiveIndex : feedActiveIndex;
  const setActiveIndex = useCallback(
    (index: number) => {
      if (previewVideo) return;
      const safe = Math.max(0, index);
      if (collectionId) {
        setCollectionActiveIndex(safe);
      } else {
        setFeedActiveIndex(safe);
      }
    },
    [previewVideo, collectionId, setFeedActiveIndex]
  );

  // Revalidate stored URI permissions when opening a collection in the player
  useEffect(() => {
    if (collectionId) {
      void revalidateCollection(collectionId);
    }
  }, [collectionId, revalidateCollection]);

  // Clamp collection index safely if videos are removed or deleted
  useEffect(() => {
    if (collectionId && videos.length > 0 && collectionActiveIndex >= videos.length) {
      setCollectionActiveIndex(videos.length - 1);
    }
  }, [collectionId, videos.length, collectionActiveIndex]);

  const currentVideo =
    videos.length > 0
      ? videos[Math.max(0, Math.min(activeIndex, videos.length - 1))]
      : null;

  const [optionsVisible, setOptionsVisible] = useState(false);
  const [addToCollectionVisible, setAddToCollectionVisible] = useState(false);
  const [captionPreview, setCaptionPreview] = useState<{
    caption: string;
    fileName?: string;
  } | null>(null);
  const [isSharing, setIsSharing] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<VideoItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteResult, setDeleteResult] = useState<DeleteVideoResult | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const isModalOpen =
    optionsVisible ||
    addToCollectionVisible ||
    Boolean(captionPreview) ||
    Boolean(deleteTarget);

  const showToast = useCallback((message: string) => {
    setToast(message);
    setTimeout(() => {
      setToast((curr) => (curr === message ? null : curr));
    }, 2600);
  }, []);

  const isFocused = useIsFocused();
  const insets = useSafeAreaInsets();
  const windowDims = useWindowDimensions();

  // Measure the exact viewport height so snapping stays pixel-perfect across Android devices
  const [viewport, setViewport] = useState({
    width: windowDims.width,
    height: windowDims.height,
  });

  const flatListRef = useRef<FlatList<VideoItem>>(null);
  const activeIndexRef = useRef(activeIndex);
  activeIndexRef.current = activeIndex;
  const prevViewportHeightRef = useRef(viewport.height);

  const initialIndexRef = useRef(
    Math.max(
      0,
      Math.min(
        route.params?.initialIndex ?? activeIndex,
        Math.max(0, videos.length - 1)
      )
    )
  );

  // Re-align the active reel offset after device rotation or window resize
  useEffect(() => {
    if (Math.abs(prevViewportHeightRef.current - viewport.height) >= 1) {
      prevViewportHeightRef.current = viewport.height;
      if (videos.length > 0 && viewport.height > 0) {
        const targetOffset =
          Math.max(0, Math.min(videos.length - 1, activeIndexRef.current)) *
          viewport.height;
        flatListRef.current?.scrollToOffset({
          offset: targetOffset,
          animated: false,
        });
      }
    }
  }, [viewport.height, videos.length]);

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setViewport((prev) =>
        Math.abs(prev.width - width) < 1 && Math.abs(prev.height - height) < 1
          ? prev
          : { width, height }
      );
    }
  }, []);

  const setActiveIndexRef = useRef(setActiveIndex);
  setActiveIndexRef.current = setActiveIndex;

  const onViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: Array<{ index?: number | null }> }) => {
      const visible = viewableItems[0];
      if (visible && typeof visible.index === 'number') {
        setActiveIndexRef.current(visible.index);
      }
    },
    []
  );

  const viewabilityConfigCallbackPairs = useRef([
    { viewabilityConfig: VIEWABILITY_CONFIG, onViewableItemsChanged },
  ]);

  const handleMomentumScrollEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (viewport.height <= 0) return;
      const offsetY = event.nativeEvent.contentOffset.y;
      const nextIndex = Math.max(
        0,
        Math.min(videos.length - 1, Math.round(offsetY / viewport.height))
      );
      setActiveIndex(nextIndex);
    },
    [viewport.height, videos.length, setActiveIndex]
  );

  const getItemLayout = useCallback(
    (_: ArrayLike<VideoItem> | null | undefined, index: number) => ({
      length: viewport.height,
      offset: viewport.height * index,
      index,
    }),
    [viewport.height]
  );

  const keyExtractor = useCallback((item: VideoItem) => item.id, []);

  const handleOpenCaption = useCallback((caption: string, fileName: string) => {
    setCaptionPreview({ caption, fileName });
  }, []);

  const renderItem = useCallback(
    ({ item, index }: { item: VideoItem; index: number }) => (
      <ReelPlayer
        item={item}
        index={index}
        totalCount={videos.length}
        width={viewport.width}
        height={viewport.height}
        isActive={index === activeIndex}
        shouldPreload={index === activeIndex + 1}
        isScreenFocused={isFocused && !isModalOpen}
        muted={muted}
        bottomInset={insets.bottom}
        leftInset={insets.left}
        rightInset={insets.right}
        onPressCaption={handleOpenCaption}
      />
    ),
    [
      videos.length,
      viewport.width,
      viewport.height,
      activeIndex,
      isFocused,
      isModalOpen,
      muted,
      insets.bottom,
      insets.left,
      insets.right,
      handleOpenCaption,
    ]
  );

  const handlePickAgain = useCallback(async () => {
    const res = await pickFolder();
    if (!res.ok || res.count === 0) {
      navigation.goBack();
    }
  }, [pickFolder, navigation]);

  const handleOpenDelete = useCallback(() => {
    if (!currentVideo) return;
    setDeleteResult(null);
    setDeleteTarget(currentVideo);
  }, [currentVideo]);

  const handleConfirmDelete = useCallback(async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    setDeleteResult(null);
    const result = await deleteVideoPermanently(deleteTarget.uri);
    setIsDeleting(false);

    if (result.status === 'deleted') {
      removeVideoById(deleteTarget.id);
      removeVideoFromAllCollections(deleteTarget.id);
      setDeleteTarget(null);
      setDeleteResult(null);
      showToast('Video permanently deleted');
      if (previewVideo) {
        navigation.goBack();
      }
    } else {
      setDeleteResult(result);
    }
  }, [deleteTarget, removeVideoById, removeVideoFromAllCollections, showToast, previewVideo, navigation]);

  const handleRemoveStaleReference = useCallback(() => {
    if (!deleteTarget) return;
    removeVideoById(deleteTarget.id);
    removeVideoFromAllCollections(deleteTarget.id);
    setDeleteTarget(null);
    setDeleteResult(null);
    showToast('Removed unavailable entry');
  }, [deleteTarget, removeVideoById, removeVideoFromAllCollections, showToast]);

  const handleReconnectFolder = useCallback(async () => {
    setDeleteTarget(null);
    setDeleteResult(null);
    const res = await pickFolder();
    if (res.ok) {
      if (collectionId) {
        await revalidateCollection(collectionId);
      }
      showToast('Folder permissions updated');
    }
  }, [pickFolder, collectionId, revalidateCollection, showToast]);

  const handleRemoveCurrentFromCollection = useCallback(() => {
    if (!collectionId || !currentVideo || !activeCollection) return;
    removeVideoFromCollection(collectionId, currentVideo.id);
    showToast(`Removed from ${activeCollection.name}`);
  }, [collectionId, currentVideo, activeCollection, removeVideoFromCollection, showToast]);

  const handleShareCurrentReel = useCallback(async () => {
    if (!currentVideo || isSharing) return;
    setIsSharing(true);
    const result = await shareReelVideo(currentVideo);
    setIsSharing(false);

    if (result.status !== 'opened') {
      const buttons =
        result.status === 'permission_denied'
          ? [
              { text: 'Close', style: 'cancel' as const },
              {
                text: 'Reconnect Folder',
                onPress: () => {
                  void pickFolder();
                },
              },
            ]
          : [{ text: 'OK' }];
      Alert.alert('Could Not Share Reel', result.message, buttons);
    }
  }, [currentVideo, isSharing, pickFolder]);

  const currentVideoCollectionCount = currentVideo
    ? getCollectionIdsForVideo(currentVideo.id).length
    : 0;

  if (videos.length === 0) {
    return (
      <View style={styles.emptyRoot}>
        <StatusBar style="light" hidden={false} />
        <Ionicons
          name={collectionId ? 'albums-outline' : 'videocam-off-outline'}
          size={36}
          color={COLORS.textMuted}
        />
        <Text style={styles.emptyTitle}>
          {collectionId
            ? activeCollection
              ? 'No playable videos in collection'
              : 'Collection not found'
            : error
              ? 'Folder access lost'
              : 'No videos to play'}
        </Text>
        <Text style={styles.emptySubtitle}>
          {collectionId
            ? 'Add accessible videos to this collection or reconnect your folder permissions.'
            : error || 'Select a folder containing downloaded videos to start your flow.'}
        </Text>
        <View style={styles.emptyActions}>
          {!collectionId ? (
            <Pressable
              onPress={handlePickAgain}
              style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
            >
              <Text style={styles.primaryBtnText}>Select Folder</Text>
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => navigation.goBack()}
            style={({ pressed }) => [
              collectionId ? styles.primaryBtn : styles.secondaryBtn,
              pressed && styles.pressed,
            ]}
          >
            <Text style={collectionId ? styles.primaryBtnText : styles.secondaryBtnText}>
              {collectionId ? 'Go Back' : 'Back Home'}
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root} onLayout={handleLayout}>
      <StatusBar style="light" />

      <FlatList
        ref={flatListRef}
        data={videos}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        getItemLayout={getItemLayout}
        initialScrollIndex={
          initialIndexRef.current < videos.length ? initialIndexRef.current : 0
        }
        pagingEnabled
        snapToInterval={viewport.height}
        snapToAlignment="start"
        decelerationRate="fast"
        disableIntervalMomentum
        showsVerticalScrollIndicator={false}
        bounces={false}
        overScrollMode="never"
        windowSize={3}
        initialNumToRender={2}
        maxToRenderPerBatch={2}
        updateCellsBatchingPeriod={30}
        onMomentumScrollEnd={handleMomentumScrollEnd}
        viewabilityConfigCallbackPairs={viewabilityConfigCallbackPairs.current}
        extraData={`${activeIndex}_${isFocused}_${isModalOpen}_${muted}_${viewport.width}_${viewport.height}`}
        onScrollToIndexFailed={({ index }) => {
          setTimeout(() => {
            flatListRef.current?.scrollToOffset({
              offset: index * viewport.height,
              animated: false,
            });
          }, 80);
        }}
      />

      {/* Ultra-minimal floating controls — no heavy navigation bar */}
      <View
        pointerEvents="box-none"
        style={[
          styles.topOverlay,
          {
            top: Math.max(14, insets.top + 8),
            left: Math.max(14, insets.left + 8),
            right: Math.max(14, insets.right + 8),
          },
        ]}
      >
        <View style={styles.leftOverlay}>
          <Pressable
            onPress={() => navigation.goBack()}
            style={({ pressed }) => [styles.cornerBtn, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Back"
          >
            <Ionicons name="chevron-back" size={20} color={COLORS.textPrimary} />
          </Pressable>

          {activeCollection ? (
            <View style={styles.collectionPill}>
              <Ionicons name="albums" size={12} color={COLORS.violetSoft} />
              <Text style={styles.collectionPillText} numberOfLines={1}>
                {activeCollection.name}
              </Text>
            </View>
          ) : previewVideo ? (
            <View style={styles.collectionPill}>
              <Ionicons name="eye-outline" size={12} color={COLORS.violetSoft} />
              <Text style={styles.collectionPillText} numberOfLines={1}>
                Preview
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.rightActions}>
          <Pressable
            onPress={toggleMute}
            style={({ pressed }) => [styles.cornerBtn, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={muted ? 'Unmute video' : 'Mute video'}
          >
            <Ionicons
              name={muted ? 'volume-mute-outline' : 'volume-high-outline'}
              size={18}
              color={COLORS.textPrimary}
            />
          </Pressable>

          <Pressable
            onPress={() => setOptionsVisible(true)}
            style={({ pressed }) => [styles.cornerBtn, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Video options"
          >
            <Ionicons name="ellipsis-vertical" size={18} color={COLORS.textPrimary} />
          </Pressable>
        </View>
      </View>

      {toast ? (
        <View
          pointerEvents="none"
          style={[
            styles.toastWrap,
            { bottom: Math.max(54, insets.bottom + 48) },
          ]}
        >
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      ) : null}

      <VideoOptionsSheet
        visible={optionsVisible}
        videoTitle={currentVideo?.displayName ?? 'Video'}
        collectionCount={currentVideoCollectionCount}
        activeCollectionName={activeCollection?.name ?? null}
        onClose={() => setOptionsVisible(false)}
        onShareReel={() => {
          void handleShareCurrentReel();
        }}
        onAddToCollection={() => setAddToCollectionVisible(true)}
        onRemoveFromCollection={
          activeCollection ? handleRemoveCurrentFromCollection : undefined
        }
        onDeletePermanently={handleOpenDelete}
        onOpenSettings={() => navigation.navigate('Settings')}
      />

      <CaptionPreviewSheet
        visible={Boolean(captionPreview)}
        caption={captionPreview?.caption ?? ''}
        fileName={captionPreview?.fileName}
        onClose={() => setCaptionPreview(null)}
      />

      <AddToCollectionSheet
        visible={addToCollectionVisible}
        video={currentVideo}
        sourceFolderUri={currentVideo?.sourceFolderUri ?? folderUri}
        onClose={() => setAddToCollectionVisible(false)}
        onFeedback={showToast}
      />

      <DeleteVideoDialog
        visible={Boolean(deleteTarget)}
        videoTitle={deleteTarget?.displayName ?? ''}
        isDeleting={isDeleting}
        result={deleteResult}
        onCancel={() => {
          setDeleteTarget(null);
          setDeleteResult(null);
        }}
        onConfirmDelete={handleConfirmDelete}
        onReconnectFolder={handleReconnectFolder}
        onRemoveStaleReference={handleRemoveStaleReference}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  topOverlay: {
    position: 'absolute',
    left: 14,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 30,
  },
  leftOverlay: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
    marginRight: 8,
  },
  collectionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(10, 10, 14, 0.52)',
    borderWidth: 1,
    borderColor: 'rgba(192, 132, 252, 0.28)',
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 7,
    maxWidth: 190,
  },
  collectionPillText: {
    color: COLORS.textPrimary,
    fontSize: 12.5,
    fontWeight: '600',
  },
  rightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  toastWrap: {
    position: 'absolute',
    alignSelf: 'center',
    backgroundColor: 'rgba(18, 18, 24, 0.92)',
    borderWidth: 1,
    borderColor: COLORS.borderAccent,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 9,
    zIndex: 40,
  },
  toastText: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  cornerBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(10, 10, 14, 0.36)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.10)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.72,
    transform: [{ scale: 0.94 }],
  },
  emptyRoot: {
    flex: 1,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 12,
  },
  emptyTitle: {
    color: COLORS.textPrimary,
    fontSize: 20,
    fontWeight: '700',
    marginTop: 6,
  },
  emptySubtitle: {
    color: COLORS.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  emptyActions: {
    marginTop: 14,
    flexDirection: 'row',
    gap: 12,
  },
  primaryBtn: {
    backgroundColor: COLORS.violet,
    paddingHorizontal: 22,
    paddingVertical: 13,
    borderRadius: 14,
  },
  primaryBtnText: {
    color: COLORS.textPrimary,
    fontSize: 14.5,
    fontWeight: '700',
  },
  secondaryBtn: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 22,
    paddingVertical: 13,
    borderRadius: 14,
  },
  secondaryBtnText: {
    color: COLORS.textSecondary,
    fontSize: 14.5,
    fontWeight: '600',
  },
});
