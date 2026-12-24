import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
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
import { useVideoFeedContext } from '../context/VideoFeedContext';
import { COLORS } from '../theme/colors';
import type { RootStackParamList, VideoItem } from '../types/video';

type Props = NativeStackScreenProps<RootStackParamList, 'Reels'>;

const VIEWABILITY_CONFIG = {
  itemVisiblePercentThreshold: 60,
  minimumViewTime: 40,
};

export function ReelsScreen({ navigation, route }: Props) {
  const {
    videos,
    activeIndex,
    setActiveIndex,
    muted,
    toggleMute,
    error,
    pickFolder,
  } = useVideoFeedContext();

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

  const onViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: Array<{ index?: number | null }> }) => {
      const visible = viewableItems[0];
      if (visible && typeof visible.index === 'number') {
        setActiveIndex(visible.index);
      }
    },
    [setActiveIndex]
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
        isScreenFocused={isFocused}
        muted={muted}
        bottomInset={insets.bottom}
        leftInset={insets.left}
        rightInset={insets.right}
      />
    ),
    [
      videos.length,
      viewport.width,
      viewport.height,
      activeIndex,
      isFocused,
      muted,
      insets.bottom,
      insets.left,
      insets.right,
    ]
  );

  const handlePickAgain = useCallback(async () => {
    const res = await pickFolder();
    if (!res.ok || res.count === 0) {
      navigation.goBack();
    }
  }, [pickFolder, navigation]);

  if (videos.length === 0) {
    return (
      <View style={styles.emptyRoot}>
        <StatusBar style="light" hidden={false} />
        <Ionicons name="videocam-off-outline" size={36} color={COLORS.textMuted} />
        <Text style={styles.emptyTitle}>
          {error ? 'Folder access lost' : 'No videos to play'}
        </Text>
        <Text style={styles.emptySubtitle}>
          {error || 'Select a folder containing downloaded videos to start your flow.'}
        </Text>
        <View style={styles.emptyActions}>
          <Pressable
            onPress={handlePickAgain}
            style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
          >
            <Text style={styles.primaryBtnText}>Select Folder</Text>
          </Pressable>
          <Pressable
            onPress={() => navigation.goBack()}
            style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
          >
            <Text style={styles.secondaryBtnText}>Back Home</Text>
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
        extraData={`${activeIndex}_${isFocused}_${muted}_${viewport.width}_${viewport.height}`}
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
        <Pressable
          onPress={() => navigation.goBack()}
          style={({ pressed }) => [styles.cornerBtn, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Back to home"
        >
          <Ionicons name="chevron-back" size={20} color={COLORS.textPrimary} />
        </Pressable>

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
            onPress={() => navigation.navigate('Settings')}
            style={({ pressed }) => [styles.cornerBtn, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Open settings"
          >
            <Ionicons name="ellipsis-vertical" size={18} color={COLORS.textPrimary} />
          </Pressable>
        </View>
      </View>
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
  rightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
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
