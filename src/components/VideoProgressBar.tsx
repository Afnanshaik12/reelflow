import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { COLORS } from '../theme/colors';

interface VideoProgressBarProps {
  /** Normalized progress in range [0, 1] */
  progress: number;
  /** Subtle bottom offset to sit cleanly above Android gesture nav bar */
  bottomInset?: number;
  /** Slightly highlight track when paused */
  isPaused?: boolean;
}

/**
 * Minimal, razor-thin Reels playback progress indicator.
 * Driven by Reanimated on the UI thread for buttery frame pacing.
 */
export function VideoProgressBar({
  progress,
  bottomInset = 0,
  isPaused = false,
}: VideoProgressBarProps) {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  const animatedProgress = useSharedValue(clamped);

  useEffect(() => {
    // Snap immediately when a video loops back to 0; interpolate smoothly otherwise.
    if (clamped < animatedProgress.value - 0.35 || clamped === 0) {
      animatedProgress.value = clamped;
    } else {
      animatedProgress.value = withTiming(clamped, {
        duration: 120,
        easing: Easing.linear,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clamped]);

  const fillStyle = useAnimatedStyle(() => ({
    width: `${animatedProgress.value * 100}%`,
  }));

  return (
    <View
      pointerEvents="none"
      style={[
        styles.container,
        { bottom: Math.max(0, bottomInset) },
      ]}
    >
      <View style={[styles.track, isPaused && styles.trackPaused]}>
        <Animated.View style={[styles.fill, isPaused && styles.fillPaused, fillStyle]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 0,
    right: 0,
    paddingHorizontal: 0,
    zIndex: 20,
  },
  track: {
    height: 2.2,
    width: '100%',
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    overflow: 'hidden',
  },
  trackPaused: {
    height: 3.2,
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
  },
  fill: {
    height: '100%',
    backgroundColor: COLORS.violetSoft,
  },
  fillPaused: {
    backgroundColor: COLORS.textPrimary,
  },
});
