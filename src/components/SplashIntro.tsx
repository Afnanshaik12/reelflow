import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as SplashScreen from 'expo-splash-screen';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { ReelFlowLogo } from './ReelFlowLogo';
import { BRAND, COLORS } from '../theme/colors';

interface SplashIntroProps {
  onComplete: () => void;
}

/**
 * Lightweight, polished 1.8s launch animation shown once per cold app start.
 * Sequence:
 * 1. Pure black canvas (#080808)
 * 2. Logo fades & scales in with subtle ambient violet aura
 * 3. Flowing light sweep passes diagonally across the logo
 * 4. ReelFlow wordmark & tagline glide in
 * 5. Entire overlay smoothly fades into the main application
 */
export function SplashIntro({ onComplete }: SplashIntroProps) {
  const containerOpacity = useSharedValue(1);
  const logoOpacity = useSharedValue(0);
  const logoScale = useSharedValue(0.76);
  const auraOpacity = useSharedValue(0);
  const auraScale = useSharedValue(0.6);
  const sheenX = useSharedValue(-140);
  const sheenOpacity = useSharedValue(0);
  const titleOpacity = useSharedValue(0);
  const titleY = useSharedValue(14);
  const taglineOpacity = useSharedValue(0);
  const taglineY = useSharedValue(10);

  useEffect(() => {
    // Hand off seamlessly from the native Android splash screen.
    const hideNative = setTimeout(() => {
      void SplashScreen.hideAsync().catch(() => {});
    }, 30);

    // 1. Logo fade + smooth scale-up
    logoOpacity.value = withTiming(1, {
      duration: 520,
      easing: Easing.out(Easing.cubic),
    });
    logoScale.value = withTiming(1, {
      duration: 680,
      easing: Easing.out(Easing.back(1.35)),
    });

    // 2. Ambient violet aura pulse
    auraOpacity.value = withSequence(
      withTiming(0.85, { duration: 640, easing: Easing.out(Easing.quad) }),
      withTiming(0.45, { duration: 760, easing: Easing.inOut(Easing.quad) })
    );
    auraScale.value = withTiming(1.18, {
      duration: 1200,
      easing: Easing.out(Easing.cubic),
    });

    // 3. Flowing light sweep across logo
    sheenOpacity.value = withDelay(
      340,
      withSequence(
        withTiming(0.9, { duration: 220 }),
        withTiming(0, { duration: 480 })
      )
    );
    sheenX.value = withDelay(
      340,
      withTiming(140, {
        duration: 720,
        easing: Easing.inOut(Easing.cubic),
      })
    );

    // 4. Wordmark & tagline entrance
    titleOpacity.value = withDelay(
      460,
      withTiming(1, { duration: 440, easing: Easing.out(Easing.cubic) })
    );
    titleY.value = withDelay(
      460,
      withTiming(0, { duration: 480, easing: Easing.out(Easing.cubic) })
    );

    taglineOpacity.value = withDelay(
      680,
      withTiming(1, { duration: 420, easing: Easing.out(Easing.cubic) })
    );
    taglineY.value = withDelay(
      680,
      withTiming(0, { duration: 440, easing: Easing.out(Easing.cubic) })
    );

    // 5. Fade into main app around 1.55s–1.9s
    containerOpacity.value = withDelay(
      1480,
      withTiming(0, { duration: 380, easing: Easing.inOut(Easing.cubic) })
    );

    const finishTimer = setTimeout(() => {
      onComplete();
    }, 1880);

    return () => {
      clearTimeout(hideNative);
      clearTimeout(finishTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const containerStyle = useAnimatedStyle(() => ({
    opacity: containerOpacity.value,
  }));

  const logoStyle = useAnimatedStyle(() => ({
    opacity: logoOpacity.value,
    transform: [{ scale: logoScale.value }],
  }));

  const auraStyle = useAnimatedStyle(() => ({
    opacity: auraOpacity.value,
    transform: [{ scale: auraScale.value }],
  }));

  const sheenStyle = useAnimatedStyle(() => ({
    opacity: sheenOpacity.value,
    transform: [{ translateX: sheenX.value }, { rotate: '22deg' }],
  }));

  const titleStyle = useAnimatedStyle(() => ({
    opacity: titleOpacity.value,
    transform: [{ translateY: titleY.value }],
  }));

  const taglineStyle = useAnimatedStyle(() => ({
    opacity: taglineOpacity.value,
    transform: [{ translateY: taglineY.value }],
  }));

  return (
    <Animated.View pointerEvents="auto" style={[styles.overlay, containerStyle]}>
      <View style={styles.center}>
        <View style={styles.logoStage}>
          <Animated.View style={[styles.auraWrap, auraStyle]}>
            <LinearGradient
              colors={['rgba(168, 85, 247, 0.42)', 'rgba(109, 40, 217, 0.14)', 'rgba(8, 8, 8, 0)']}
              style={styles.auraCircle}
            />
          </Animated.View>

          <Animated.View style={[styles.logoClip, logoStyle]}>
            <ReelFlowLogo size={108} />
            <Animated.View pointerEvents="none" style={[styles.sheen, sheenStyle]}>
              <LinearGradient
                colors={['rgba(255,255,255,0)', 'rgba(216,180,254,0.34)', 'rgba(255,255,255,0)']}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={StyleSheet.absoluteFill}
              />
            </Animated.View>
          </Animated.View>
        </View>

        <Animated.Text style={[styles.wordmark, titleStyle]}>
          {BRAND.name}
        </Animated.Text>

        <Animated.Text style={[styles.tagline, taglineStyle]}>
          {BRAND.tagline}
        </Animated.Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 999,
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  logoStage: {
    width: 180,
    height: 180,
    alignItems: 'center',
    justifyContent: 'center',
  },
  auraWrap: {
    position: 'absolute',
    width: 210,
    height: 210,
    borderRadius: 105,
    overflow: 'hidden',
  },
  auraCircle: {
    width: '100%',
    height: '100%',
    borderRadius: 105,
  },
  logoClip: {
    width: 124,
    height: 124,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderRadius: 36,
  },
  sheen: {
    position: 'absolute',
    width: 56,
    height: 200,
    top: -38,
  },
  wordmark: {
    marginTop: 6,
    color: COLORS.textPrimary,
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: 1.6,
  },
  tagline: {
    marginTop: 10,
    color: COLORS.textSecondary,
    fontSize: 13.5,
    fontWeight: '500',
    letterSpacing: 0.4,
    textAlign: 'center',
  },
});
