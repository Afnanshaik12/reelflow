import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  type AppStateStatus,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useEventListener } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { VideoProgressBar } from './VideoProgressBar';
import { COLORS, GRADIENTS } from '../theme/colors';
import type { VideoItem } from '../types/video';
import { isCaptionExpandable, resolveVideoCaption } from '../utils/captionUtils';

interface ReelPlayerProps {
  item: VideoItem;
  index: number;
  totalCount: number;
  height: number;
  width: number;
  isActive: boolean;
  /** True only for the immediate next video so we preload without exhausting codecs */
  shouldPreload: boolean;
  /** False when user navigated to Home/Settings so playback always pauses */
  isScreenFocused: boolean;
  muted: boolean;
  bottomInset: number;
  leftInset?: number;
  rightInset?: number;
  onPressCaption?: (caption: string, fileName: string) => void;
}

interface ActiveVideoSurfaceProps {
  uri: string;
  displayName: string;
  isActive: boolean;
  isScreenFocused: boolean;
  muted: boolean;
  bottomInset: number;
  onPlaybackError?: () => void;
}

/**
 * Isolated native ExoPlayer surface.
 * Mounted STRICTLY for the active video and the next preloading video (max 2 live decoders).
 * Releasing off-screen surfaces immediately prevents black screens and OOM on 1,000+ video folders.
 */
function ActiveVideoSurface({
  uri,
  displayName,
  isActive,
  isScreenFocused,
  muted,
  bottomInset,
}: ActiveVideoSurfaceProps) {
  const [userPaused, setUserPaused] = useState(false);
  const [isBuffering, setIsBuffering] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [progress, setProgress] = useState(0);
  const [indicatorIcon, setIndicatorIcon] = useState<'play' | 'pause'>('pause');

  const appStateRef = useRef<AppStateStatus>(
    (AppState.currentState as AppStateStatus | null) ?? 'active'
  );
  const [isAppActive, setIsAppActive] = useState(AppState.currentState === 'active');

  const indicatorOpacity = useSharedValue(0);
  const indicatorScale = useSharedValue(0.75);

  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = true;
    instance.muted = muted;
    instance.timeUpdateEventInterval = isActive ? 0.1 : 0;
  });

  // Track app foreground/background state to pause audio & video reliably
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      appStateRef.current = nextState;
      setIsAppActive(nextState === 'active');
    });
    return () => sub.remove();
  }, []);

  // Reset per-visit state when becoming inactive (so returning auto-plays like Reels)
  useEffect(() => {
    if (!isActive) {
      setUserPaused(false);
      indicatorOpacity.value = 0;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive]);

  // Synchronize player mute & event polling rate
  useEffect(() => {
    try {
      player.muted = muted;
      player.timeUpdateEventInterval = isActive && isScreenFocused && isAppActive ? 0.1 : 0;
    } catch {
      // Ignore if player was just released during rapid scrolling
    }
  }, [player, muted, isActive, isScreenFocused, isAppActive]);

  // Enforce strict single-active playback invariant
  useEffect(() => {
    const shouldPlay = isActive && isScreenFocused && isAppActive && !userPaused;
    try {
      if (shouldPlay) {
        player.play();
      } else {
        player.pause();
        if (!isActive && player.currentTime > 0) {
          player.currentTime = 0;
        }
      }
    } catch {
      // Ignore transient errors during unmount
    }
  }, [player, isActive, isScreenFocused, isAppActive, userPaused]);

  useEventListener(player, 'statusChange', ({ status, error }) => {
    if (status === 'readyToPlay') {
      setIsBuffering(false);
      setHasError(false);
      // Guarantee immediate auto-play once ready if this item is active
      if (isActive && isScreenFocused && appStateRef.current === 'active' && !userPaused) {
        try {
          player.play();
        } catch {
          // ignore
        }
      }
    } else if (status === 'loading') {
      setIsBuffering(true);
    } else if (status === 'error') {
      console.warn('[ReelFlowPlayer] Playback error', {
        uri,
        displayName,
        error: error?.message ?? String(error ?? 'Unknown playback error'),
      });
      setIsBuffering(false);
      setHasError(true);
    }
  });

  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    if (!isActive) return;
    try {
      const dur = player.duration;
      if (dur && dur > 0) {
        setProgress(Math.min(1, Math.max(0, currentTime / dur)));
      }
    } catch {
      // ignore
    }
  });

  const flashIndicator = useCallback(
    (icon: 'play' | 'pause', keepVisible: boolean) => {
      setIndicatorIcon(icon);
      indicatorScale.value = 0.72;
      indicatorScale.value = withTiming(1, {
        duration: 180,
        easing: Easing.out(Easing.cubic),
      });

      if (keepVisible) {
        indicatorOpacity.value = withTiming(1, { duration: 150 });
      } else {
        indicatorOpacity.value = withSequence(
          withTiming(1, { duration: 120 }),
          withDelay(420, withTiming(0, { duration: 280 }))
        );
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const handleTogglePlayback = useCallback(() => {
    if (!isActive || hasError) return;
    setUserPaused((prev) => {
      const nextPaused = !prev;
      try {
        if (nextPaused) {
          player.pause();
          flashIndicator('pause', true);
        } else {
          player.play();
          flashIndicator('play', false);
        }
      } catch {
        // ignore
      }
      return nextPaused;
    });
  }, [isActive, hasError, player, flashIndicator]);

  const indicatorStyle = useAnimatedStyle(() => ({
    opacity: indicatorOpacity.value,
    transform: [{ scale: indicatorScale.value }],
  }));

  if (hasError) {
    return (
      <View style={styles.errorStage}>
        <View style={styles.errorIconWrap}>
          <Ionicons name="film-outline" size={28} color={COLORS.violetSoft} />
        </View>
        <Text style={styles.errorTitle} numberOfLines={1}>
          {displayName}
        </Text>
        <Text style={styles.errorSubtitle}>
          This video format isn’t supported by your device decoder.
        </Text>
        <Text style={styles.errorHint}>Swipe up for next video</Text>
      </View>
    );
  }

  return (
    <View style={styles.videoStage}>
      <VideoView
        player={player}
        style={styles.videoView}
        contentFit="contain"
        nativeControls={false}
        surfaceType="textureView"
        useExoShutter={false}
      />

      {/* Full-screen single-tap zone to pause/resume */}
      <Pressable
        onPress={handleTogglePlayback}
        style={StyleSheet.absoluteFill}
        accessibilityRole="button"
        accessibilityLabel={userPaused ? 'Resume playback' : 'Pause playback'}
      />

      {/* Subtle loading spinner only when active video is buffering */}
      {isActive && isBuffering ? (
        <View pointerEvents="none" style={styles.centerOverlay}>
          <ActivityIndicator size="small" color="rgba(255,255,255,0.7)" />
        </View>
      ) : null}

      {/* Minimal animated play / pause indicator */}
      <Animated.View
        pointerEvents="none"
        style={[styles.centerOverlay, indicatorStyle]}
      >
        <View style={styles.indicatorCircle}>
          <Ionicons
            name={indicatorIcon === 'play' ? 'play' : 'pause'}
            size={34}
            color={COLORS.textPrimary}
            style={indicatorIcon === 'play' ? styles.playIconOffset : undefined}
          />
        </View>
      </Animated.View>

      {/* Subtle top & bottom gradient scrims for crisp readability */}
      <LinearGradient
        pointerEvents="none"
        colors={GRADIENTS.reelTopScrim}
        style={styles.topScrim}
      />
      <LinearGradient
        pointerEvents="none"
        colors={GRADIENTS.reelBottomScrim}
        style={styles.bottomScrim}
      />

      {/* Minimal bottom playback progress indicator (only for active reel) */}
      {isActive ? (
        <VideoProgressBar
          progress={progress}
          bottomInset={bottomInset}
          isPaused={userPaused}
        />
      ) : null}
    </View>
  );
}

function ReelPlayerComponent({
  item,
  index,
  totalCount,
  height,
  width,
  isActive,
  shouldPreload,
  isScreenFocused,
  muted,
  bottomInset,
  leftInset = 0,
  rightInset = 0,
  onPressCaption,
}: ReelPlayerProps) {
  const shouldMountPlayer = isActive || shouldPreload;
  const caption = resolveVideoCaption(item.displayName);
  const [captionTruncated, setCaptionTruncated] = useState(false);

  useEffect(() => {
    setCaptionTruncated(false);
  }, [item.id, caption]);

  const canExpandCaption =
    Boolean(onPressCaption) && isCaptionExpandable(caption, captionTruncated);

  return (
    <View style={[styles.container, { width, height }]}>
      {shouldMountPlayer ? (
        <ActiveVideoSurface
          uri={item.uri}
          displayName={item.displayName}
          isActive={isActive}
          isScreenFocused={isScreenFocused}
          muted={muted}
          bottomInset={bottomInset}
        />
      ) : null}

      {/* Ultra-minimal bottom-left caption (expandable when truncated) + counter */}
      {isActive ? (
        <View
          pointerEvents="box-none"
          style={[
            styles.metaOverlay,
            {
              bottom: Math.max(18, bottomInset + 16),
              left: Math.max(16, leftInset + 12),
              right: Math.max(16, rightInset + 12),
            },
          ]}
        >
          {caption ? (
            canExpandCaption ? (
              <Pressable
                onPress={() => onPressCaption?.(caption, item.name)}
                style={({ pressed }) => [
                  styles.captionTapArea,
                  pressed && styles.captionPressed,
                ]}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Expand full caption"
              >
                <Text
                  style={styles.metaTitle}
                  numberOfLines={1}
                  ellipsizeMode="tail"
                  onTextLayout={(e) => {
                    if (e.nativeEvent.lines.length > 1) {
                      setCaptionTruncated(true);
                    }
                  }}
                >
                  {caption}
                </Text>
                <Text style={styles.moreLabel}>more</Text>
              </Pressable>
            ) : (
              <Text
                style={styles.metaTitle}
                numberOfLines={1}
                ellipsizeMode="tail"
                onTextLayout={(e) => {
                  if (e.nativeEvent.lines.length > 1) {
                    setCaptionTruncated(true);
                  }
                }}
              >
                {caption}
              </Text>
            )
          ) : (
            <View style={styles.emptyCaptionSpacer} />
          )}

          <Text style={styles.metaCounter}>
            {index + 1} / {totalCount}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

export const ReelPlayer = React.memo(
  ReelPlayerComponent,
  (prev, next) =>
    prev.item.id === next.item.id &&
    prev.index === next.index &&
    prev.totalCount === next.totalCount &&
    prev.height === next.height &&
    prev.width === next.width &&
    prev.isActive === next.isActive &&
    prev.shouldPreload === next.shouldPreload &&
    prev.isScreenFocused === next.isScreenFocused &&
    prev.muted === next.muted &&
    prev.bottomInset === next.bottomInset &&
    prev.leftInset === next.leftInset &&
    prev.rightInset === next.rightInset &&
    prev.onPressCaption === next.onPressCaption
);

const styles = StyleSheet.create({
  container: {
    backgroundColor: COLORS.bg,
    overflow: 'hidden',
  },
  videoStage: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoView: {
    width: '100%',
    height: '100%',
  },
  centerOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  indicatorCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: 'rgba(8, 8, 12, 0.56)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playIconOffset: {
    marginLeft: 4,
  },
  topScrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 118,
  },
  bottomScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 140,
  },
  metaOverlay: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    zIndex: 15,
  },
  captionTapArea: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  captionPressed: {
    opacity: 0.72,
  },
  moreLabel: {
    color: COLORS.violetSoft,
    fontSize: 12.5,
    fontWeight: '700',
    letterSpacing: 0.1,
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  emptyCaptionSpacer: {
    flex: 1,
  },
  metaTitle: {
    flex: 1,
    color: 'rgba(255, 255, 255, 0.72)',
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: 0.1,
    textShadowColor: 'rgba(0, 0, 0, 0.65)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  metaCounter: {
    color: 'rgba(255, 255, 255, 0.58)',
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.4,
    textShadowColor: 'rgba(0, 0, 0, 0.65)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  errorStage: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 36,
  },
  errorIconWrap: {
    width: 60,
    height: 60,
    borderRadius: 20,
    backgroundColor: COLORS.violetTint,
    borderWidth: 1,
    borderColor: COLORS.borderAccent,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  errorTitle: {
    color: COLORS.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 8,
  },
  errorSubtitle: {
    color: COLORS.textSecondary,
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
  },
  errorHint: {
    marginTop: 18,
    color: COLORS.violetSoft,
    fontSize: 12.5,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
});
