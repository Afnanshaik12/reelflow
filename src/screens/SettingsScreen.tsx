import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ReelFlowLogo } from '../components/ReelFlowLogo';
import { useVideoFeedContext } from '../context/VideoFeedContext';
import { BRAND, COLORS } from '../theme/colors';
import type { RootStackParamList } from '../types/video';
import { formatRelativeTime, formatVideoCount } from '../utils/videoUtils';

type Props = NativeStackScreenProps<RootStackParamList, 'Settings'>;

export function SettingsScreen({ navigation }: Props) {
  const {
    videos,
    folderUri,
    folderName,
    lastScannedAt,
    shuffled,
    isPickingFolder,
    isScanning,
    pickFolder,
    rescanFolder,
    toggleShuffle,
  } = useVideoFeedContext();

  const [aboutVisible, setAboutVisible] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setStatusMessage(msg);
    setTimeout(() => {
      setStatusMessage((curr) => (curr === msg ? null : curr));
    }, 2600);
  }, []);

  const handleChangeFolder = useCallback(async () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const res = await pickFolder();
    if (res.ok) {
      showToast(`Imported ${formatVideoCount(res.count)}`);
    }
  }, [pickFolder, showToast]);

  const handleRescan = useCallback(async () => {
    if (!folderUri) {
      await handleChangeFolder();
      return;
    }
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const res = await rescanFolder();
    if (res.ok) {
      showToast(`Found ${formatVideoCount(res.count)}`);
    }
  }, [folderUri, handleChangeFolder, rescanFolder, showToast]);

  const handleToggleShuffle = useCallback(() => {
    void Haptics.selectionAsync().catch(() => {});
    toggleShuffle();
  }, [toggleShuffle]);

  return (
    <View style={styles.root}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        {/* Header */}
        <View style={styles.header}>
          <Pressable
            onPress={() => navigation.goBack()}
            style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Back"
          >
            <Ionicons name="chevron-back" size={22} color={COLORS.textPrimary} />
          </Pressable>
          <Text style={styles.headerTitle}>Settings</Text>
          <View style={styles.headerSpacer} />
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          {/* Current Folder Summary */}
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>LIBRARY</Text>
            <View style={styles.card}>
              <View style={styles.summaryRow}>
                <View style={styles.rowIconWrap}>
                  <Ionicons name="folder-open" size={19} color={COLORS.violetSoft} />
                </View>
                <View style={styles.rowBody}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {folderName || 'No folder selected'}
                  </Text>
                  <Text style={styles.rowSubtitle}>
                    {folderUri
                      ? `${formatVideoCount(videos.length)} • ${formatRelativeTime(lastScannedAt)}`
                      : 'Select a folder to import your saved videos'}
                  </Text>
                </View>
              </View>

              <View style={styles.divider} />

              <Pressable
                onPress={handleChangeFolder}
                disabled={isPickingFolder || isScanning}
                style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
              >
                <View style={styles.rowIconWrap}>
                  {isPickingFolder ? (
                    <ActivityIndicator size="small" color={COLORS.violetSoft} />
                  ) : (
                    <Ionicons name="swap-horizontal-outline" size={19} color={COLORS.violetSoft} />
                  )}
                </View>
                <View style={styles.rowBody}>
                  <Text style={styles.rowTitle}>Change Video Folder</Text>
                  <Text style={styles.rowSubtitle}>
                    Browse Android storage using native picker
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
              </Pressable>

              <View style={styles.divider} />

              <Pressable
                onPress={handleRescan}
                disabled={!folderUri || isScanning || isPickingFolder}
                style={({ pressed }) => [
                  styles.row,
                  !folderUri && styles.rowDisabled,
                  pressed && folderUri && styles.rowPressed,
                ]}
              >
                <View style={styles.rowIconWrap}>
                  {isScanning ? (
                    <ActivityIndicator size="small" color={COLORS.violetSoft} />
                  ) : (
                    <Ionicons name="refresh-outline" size={19} color={COLORS.violetSoft} />
                  )}
                </View>
                <View style={styles.rowBody}>
                  <Text style={styles.rowTitle}>Rescan Selected Folder</Text>
                  <Text style={styles.rowSubtitle}>
                    Detect newly added or removed videos
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
              </Pressable>
            </View>
          </View>

          {/* Playback */}
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>PLAYBACK</Text>
            <View style={styles.card}>
              <View style={styles.row}>
                <View style={styles.rowIconWrap}>
                  <Ionicons name="shuffle-outline" size={19} color={COLORS.violetSoft} />
                </View>
                <View style={styles.rowBody}>
                  <Text style={styles.rowTitle}>Shuffle Video Order</Text>
                  <Text style={styles.rowSubtitle}>
                    Randomize your flow across the collection
                  </Text>
                </View>
                <Switch
                  value={shuffled}
                  onValueChange={handleToggleShuffle}
                  trackColor={{ false: '#27272A', true: COLORS.violet }}
                  thumbColor={COLORS.textPrimary}
                />
              </View>
            </View>
          </View>

          {/* About */}
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>ABOUT</Text>
            <View style={styles.card}>
              <Pressable
                onPress={() => setAboutVisible(true)}
                style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
              >
                <View style={styles.rowIconWrap}>
                  <Ionicons name="information-circle-outline" size={19} color={COLORS.violetSoft} />
                </View>
                <View style={styles.rowBody}>
                  <Text style={styles.rowTitle}>About {BRAND.name}</Text>
                  <Text style={styles.rowSubtitle}>
                    100% offline • Private • On-device player
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
              </Pressable>

              <View style={styles.divider} />

              <View style={styles.row}>
                <View style={styles.rowIconWrap}>
                  <Ionicons name="code-slash-outline" size={18} color={COLORS.violetSoft} />
                </View>
                <View style={styles.rowBody}>
                  <Text style={styles.rowTitle}>App Version</Text>
                </View>
                <Text style={styles.versionText}>{BRAND.version}</Text>
              </View>
            </View>
          </View>

          {statusMessage ? (
            <View style={styles.toast}>
              <Ionicons name="checkmark-circle" size={16} color={COLORS.success} />
              <Text style={styles.toastText}>{statusMessage}</Text>
            </View>
          ) : null}

          <View style={styles.footerBrand}>
            <ReelFlowLogo size={26} />
            <Text style={styles.footerTagline}>{BRAND.tagline}</Text>
          </View>
        </ScrollView>
      </SafeAreaView>

      {/* About Modal */}
      <Modal
        visible={aboutVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setAboutVisible(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setAboutVisible(false)}
        >
          <Pressable style={styles.modalCard} onPress={() => {}}>
            <ReelFlowLogo size={64} withGlow />
            <Text style={styles.modalTitle}>{BRAND.name}</Text>
            <Text style={styles.modalTagline}>{BRAND.tagline}</Text>
            <Text style={styles.modalDesc}>
              ReelFlow is your personal offline vertical video player. It uses
              Android’s native Storage Access Framework to play videos straight
              from the folder you choose—never copying, modifying, or uploading
              your files.
            </Text>
            <View style={styles.modalMetaRow}>
              <Text style={styles.modalMeta}>Version {BRAND.version}</Text>
              <Text style={styles.modalMeta}>•</Text>
              <Text style={styles.modalMeta}>No Account Needed</Text>
            </View>
            <Pressable
              onPress={() => setAboutVisible(false)}
              style={({ pressed }) => [styles.modalBtn, pressed && styles.pressed]}
            >
              <Text style={styles.modalBtnText}>Done</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  safeArea: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 14,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    color: COLORS.textPrimary,
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  headerSpacer: {
    width: 40,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 32,
    gap: 24,
  },
  section: {
    gap: 10,
  },
  sectionLabel: {
    color: COLORS.textMuted,
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 1.8,
    marginLeft: 6,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 20,
    overflow: 'hidden',
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 15,
  },
  rowPressed: {
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
  },
  rowDisabled: {
    opacity: 0.45,
  },
  rowIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: COLORS.violetTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
  rowSubtitle: {
    color: COLORS.textMuted,
    fontSize: 12.5,
    lineHeight: 17,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: COLORS.border,
    marginLeft: 68,
  },
  versionText: {
    color: COLORS.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
  toast: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.successBg,
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.28)',
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  toastText: {
    color: COLORS.success,
    fontSize: 13,
    fontWeight: '600',
  },
  footerBrand: {
    marginTop: 8,
    alignItems: 'center',
    gap: 8,
    opacity: 0.72,
  },
  footerTagline: {
    color: COLORS.textMuted,
    fontSize: 12,
    letterSpacing: 0.3,
  },
  pressed: {
    opacity: 0.8,
    transform: [{ scale: 0.96 }],
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.borderAccent,
    borderRadius: 28,
    padding: 26,
    alignItems: 'center',
    gap: 10,
  },
  modalTitle: {
    marginTop: 6,
    color: COLORS.textPrimary,
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  modalTagline: {
    color: COLORS.violetSoft,
    fontSize: 12.5,
    fontWeight: '600',
  },
  modalDesc: {
    marginTop: 6,
    color: COLORS.textSecondary,
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
  },
  modalMetaRow: {
    marginTop: 4,
    flexDirection: 'row',
    gap: 8,
  },
  modalMeta: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: '500',
  },
  modalBtn: {
    marginTop: 12,
    width: '100%',
    backgroundColor: COLORS.violet,
    borderRadius: 14,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBtnText: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
});
