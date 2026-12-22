import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ReelFlowLogo } from './ReelFlowLogo';
import { BRAND, COLORS, GRADIENTS } from '../theme/colors';

interface WelcomeScreenProps {
  onSelectFolder: () => void;
  isBusy: boolean;
  error: string | null;
  onDismissError?: () => void;
}

export function WelcomeScreen({
  onSelectFolder,
  isBusy,
  error,
  onDismissError,
}: WelcomeScreenProps) {
  return (
    <View style={styles.root}>
      {/* Subtle electric-violet ambient glow at top */}
      <LinearGradient
        colors={GRADIENTS.ambientTop}
        style={styles.ambientGlow}
        pointerEvents="none"
      />

      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.brandRow}>
          <Text style={styles.brandText}>{BRAND.name}</Text>
        </View>

        <View style={styles.hero}>
          <View style={styles.logoRing}>
            <ReelFlowLogo size={92} withGlow />
          </View>

          <Text style={styles.heading}>Your Reels. Your Way.</Text>

          <Text style={styles.description}>
            Bring your video collection to life. Import your folder and enjoy a
            seamless offline viewing experience.
          </Text>

          {error ? (
            <Pressable
              onPress={onDismissError}
              style={styles.errorBanner}
              accessibilityRole="alert"
            >
              <Ionicons
                name="alert-circle-outline"
                size={18}
                color={COLORS.error}
              />
              <Text style={styles.errorText}>{error}</Text>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.footer}>
          <Pressable
            onPress={onSelectFolder}
            disabled={isBusy}
            style={({ pressed }) => [
              styles.primaryBtnWrap,
              pressed && !isBusy && styles.btnPressed,
              isBusy && styles.btnDisabled,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Select Video Folder"
          >
            <LinearGradient
              colors={GRADIENTS.accentHorizontal}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={styles.primaryBtn}
            >
              {isBusy ? (
                <ActivityIndicator color={COLORS.textPrimary} size="small" />
              ) : (
                <>
                  <Ionicons
                    name="folder-open-outline"
                    size={20}
                    color={COLORS.textPrimary}
                  />
                  <Text style={styles.primaryBtnText}>Select Video Folder</Text>
                </>
              )}
            </LinearGradient>
          </Pressable>

          <View style={styles.privacyRow}>
            <Ionicons
              name="shield-checkmark-outline"
              size={13}
              color={COLORS.textMuted}
            />
            <Text style={styles.secondaryText}>
              100% Offline • Private • No Account Required
            </Text>
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  ambientGlow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 440,
  },
  safeArea: {
    flex: 1,
    paddingHorizontal: 26,
    justifyContent: 'space-between',
  },
  brandRow: {
    paddingTop: 14,
    alignItems: 'center',
  },
  brandText: {
    color: COLORS.textSecondary,
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 2.2,
  },
  hero: {
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  logoRing: {
    width: 144,
    height: 144,
    borderRadius: 42,
    backgroundColor: 'rgba(20, 16, 30, 0.72)',
    borderWidth: 1,
    borderColor: COLORS.borderAccent,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 34,
    shadowColor: COLORS.violetBright,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.32,
    shadowRadius: 28,
    elevation: 16,
  },
  heading: {
    color: COLORS.textPrimary,
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: -0.7,
    textAlign: 'center',
  },
  description: {
    marginTop: 14,
    color: COLORS.textSecondary,
    fontSize: 15.5,
    lineHeight: 23,
    textAlign: 'center',
    maxWidth: 320,
  },
  errorBanner: {
    marginTop: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.errorBg,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    maxWidth: 340,
  },
  errorText: {
    color: '#FCA5A5',
    fontSize: 13,
    lineHeight: 18,
    flex: 1,
  },
  footer: {
    paddingBottom: 22,
    alignItems: 'center',
    gap: 16,
  },
  primaryBtnWrap: {
    width: '100%',
    borderRadius: 18,
    overflow: 'hidden',
    shadowColor: COLORS.violetMid,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4,
    shadowRadius: 20,
    elevation: 10,
  },
  primaryBtn: {
    height: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 24,
  },
  primaryBtnText: {
    color: COLORS.textPrimary,
    fontSize: 16.5,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  btnPressed: {
    transform: [{ scale: 0.98 }],
    opacity: 0.92,
  },
  btnDisabled: {
    opacity: 0.72,
  },
  privacyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  secondaryText: {
    color: COLORS.textMuted,
    fontSize: 12.5,
    fontWeight: '500',
    letterSpacing: 0.2,
  },
});
