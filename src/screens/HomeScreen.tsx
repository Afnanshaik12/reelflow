import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { WelcomeScreen } from '../components/WelcomeScreen';
import { ReelFlowLogo } from '../components/ReelFlowLogo';
import { CollectionFormModal } from '../components/CollectionFormModal';
import { useVideoFeedContext } from '../context/VideoFeedContext';
import { useCollectionsContext } from '../context/CollectionsContext';
import { BRAND, COLORS, GRADIENTS } from '../theme/colors';
import type { RootStackParamList } from '../types/video';
import { formatRelativeTime, formatVideoCount } from '../utils/videoUtils';

type Props = NativeStackScreenProps<RootStackParamList, 'Home'>;

export function HomeScreen({ navigation }: Props) {
  const {
    videos,
    activeIndex,
    folderUri,
    folderName,
    lastScannedAt,
    shuffled,
    truncated,
    diagnostics,
    isHydrating,
    isScanning,
    isPickingFolder,
    error,
    errorCode,
    pickFolder,
    rescanFolder,
    toggleShuffle,
    dismissError,
  } = useVideoFeedContext();

  const { collections, createCollection } = useCollectionsContext();
  const [createCollectionVisible, setCreateCollectionVisible] = useState(false);

  const isBusy = isPickingFolder || isScanning;
  const hasPermissionProblem =
    errorCode === 'permission_revoked' || errorCode === 'folder_missing';

  const handleSelectFolder = useCallback(async () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const result = await pickFolder();
    if (result.ok && result.count > 0) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      navigation.navigate('Reels', { initialIndex: 0 });
    }
  }, [pickFolder, navigation]);

  const handleWatchReels = useCallback(() => {
    if (videos.length === 0) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    navigation.navigate('Reels', { initialIndex: activeIndex });
  }, [videos.length, navigation, activeIndex]);

  const handleRescan = useCallback(async () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    await rescanFolder();
  }, [rescanFolder]);

  const handleToggleShuffle = useCallback(() => {
    void Haptics.selectionAsync().catch(() => {});
    toggleShuffle();
  }, [toggleShuffle]);

  // First-time experience (no folder selected yet)
  if (!folderUri && !isHydrating) {
    return (
      <WelcomeScreen
        onSelectFolder={handleSelectFolder}
        isBusy={isBusy}
        error={error}
        onDismissError={dismissError}
      />
    );
  }

  return (
    <View style={styles.root}>
      <LinearGradient
        colors={GRADIENTS.ambientTop}
        style={styles.ambientGlow}
        pointerEvents="none"
      />

      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        {/* Minimal top bar */}
        <View style={styles.header}>
          <View style={styles.brandLockup}>
            <ReelFlowLogo size={30} />
            <Text style={styles.brandTitle}>{BRAND.name}</Text>
          </View>

          <Pressable
            onPress={() => navigation.navigate('Settings')}
            style={({ pressed }) => [styles.iconBtn, pressed && styles.btnPressed]}
            accessibilityRole="button"
            accessibilityLabel="Open settings"
          >
            <Ionicons name="settings-outline" size={21} color={COLORS.textPrimary} />
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          {/* Main Collection Hero Card */}
          <LinearGradient
            colors={GRADIENTS.cardViolet}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.heroCard}
          >
            <View style={styles.heroTopRow}>
              <View style={styles.folderPill}>
                <Ionicons name="folder" size={13} color={COLORS.violetSoft} />
                <Text style={styles.folderPillText} numberOfLines={1}>
                  {folderName || 'Selected Folder'}
                </Text>
              </View>

              <View style={styles.offlineBadge}>
                <View style={styles.offlineDot} />
                <Text style={styles.offlineBadgeText}>Offline</Text>
              </View>
            </View>

            <View style={styles.countBlock}>
              {isHydrating || (isScanning && videos.length === 0) ? (
                <View style={styles.scanningRow}>
                  <ActivityIndicator color={COLORS.violetSoft} size="small" />
                  <Text style={styles.scanningText}>Scanning folder…</Text>
                </View>
              ) : (
                <>
                  <Text style={styles.countNumber}>
                    {videos.length.toLocaleString()}
                  </Text>
                  <Text style={styles.countLabel}>
                    {videos.length === 1 ? 'video ready to flow' : 'videos ready to flow'}
                  </Text>
                </>
              )}

              <Text style={styles.syncText}>
                {isScanning && videos.length > 0
                  ? 'Refreshing collection…'
                  : `Last scanned ${formatRelativeTime(lastScannedAt)}${shuffled ? ' • Shuffled' : ''}`}
              </Text>
            </View>

            {truncated ? (
              <Text style={styles.noticeText}>
                Showing the first {formatVideoCount(videos.length)} from this large folder.
              </Text>
            ) : null}

            {/* Primary Action */}
            {videos.length > 0 && !hasPermissionProblem ? (
              <Pressable
                onPress={handleWatchReels}
                style={({ pressed }) => [
                  styles.watchBtnWrap,
                  pressed && styles.btnPressed,
                ]}
                accessibilityRole="button"
                accessibilityLabel="Watch Reels"
              >
                <LinearGradient
                  colors={GRADIENTS.accentHorizontal}
                  start={{ x: 0, y: 0.5 }}
                  end={{ x: 1, y: 0.5 }}
                  style={styles.watchBtn}
                >
                  <Ionicons name="play" size={19} color={COLORS.textPrimary} />
                  <Text style={styles.watchBtnText}>
                    {activeIndex > 0 ? `Resume Flow (${activeIndex + 1}/${videos.length})` : 'Start Watching'}
                  </Text>
                </LinearGradient>
              </Pressable>
            ) : (
              <Pressable
                onPress={handleSelectFolder}
                disabled={isBusy}
                style={({ pressed }) => [
                  styles.watchBtnWrap,
                  pressed && !isBusy && styles.btnPressed,
                  isBusy && styles.btnDisabled,
                ]}
                accessibilityRole="button"
                accessibilityLabel={hasPermissionProblem ? 'Reconnect Folder' : 'Select Video Folder'}
              >
                <LinearGradient
                  colors={GRADIENTS.accentHorizontal}
                  start={{ x: 0, y: 0.5 }}
                  end={{ x: 1, y: 0.5 }}
                  style={styles.watchBtn}
                >
                  {isBusy ? (
                    <ActivityIndicator color={COLORS.textPrimary} size="small" />
                  ) : (
                    <>
                      <Ionicons name="folder-open-outline" size={19} color={COLORS.textPrimary} />
                      <Text style={styles.watchBtnText}>
                        {hasPermissionProblem ? 'Reconnect Folder' : 'Select Video Folder'}
                      </Text>
                    </>
                  )}
                </LinearGradient>
              </Pressable>
            )}
          </LinearGradient>

          {/* Error or Empty Folder Messaging */}
          {error ? (
            <View style={styles.alertCard}>
              <Ionicons name="alert-circle-outline" size={20} color={COLORS.error} />
              <View style={styles.alertBody}>
                <Text style={styles.alertTitle}>Folder access needed</Text>
                <Text style={styles.alertText}>{error}</Text>
              </View>
            </View>
          ) : !isHydrating && !isScanning && videos.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="videocam-off-outline" size={24} color={COLORS.textMuted} />
              <Text style={styles.emptyTitle}>No videos found in this folder</Text>
              <Text style={styles.emptyDesc}>
                Choose a folder containing MP4, MOV, MKV, WEBM, AVI, or other Android-compatible videos.
              </Text>
              {diagnostics ? (
                <Text style={styles.diagText}>
                  Scanned {diagnostics.documentsDiscovered.toLocaleString()} item
                  {diagnostics.documentsDiscovered === 1 ? '' : 's'} across{' '}
                  {diagnostics.directoriesVisited} folder
                  {diagnostics.directoriesVisited === 1 ? '' : 's'}
                  {diagnostics.skippedCount > 0 ? ` • ${diagnostics.skippedCount} skipped` : ''}
                  {diagnostics.hasReadPermission ? ' • Access active' : ' • Reconnect needed'}
                </Text>
              ) : null}
              {diagnostics && diagnostics.sampleRejected.length > 0 ? (
                <Text style={styles.diagDetail} numberOfLines={2}>
                  Skipped: {diagnostics.sampleRejected[0]}
                </Text>
              ) : null}
            </View>
          ) : null}

          {/* Clean Quick Actions */}
          <View style={styles.actionsGrid}>
            <Pressable
              onPress={handleSelectFolder}
              disabled={isBusy}
              style={({ pressed }) => [
                styles.actionTile,
                pressed && !isBusy && styles.tilePressed,
              ]}
            >
              <View style={styles.actionIconWrap}>
                <Ionicons name="swap-horizontal-outline" size={20} color={COLORS.violetSoft} />
              </View>
              <Text style={styles.actionLabel}>Change Folder</Text>
            </Pressable>

            <Pressable
              onPress={handleRescan}
              disabled={isBusy || !folderUri}
              style={({ pressed }) => [
                styles.actionTile,
                pressed && !isBusy && styles.tilePressed,
              ]}
            >
              <View style={styles.actionIconWrap}>
                {isScanning ? (
                  <ActivityIndicator size="small" color={COLORS.violetSoft} />
                ) : (
                  <Ionicons name="refresh-outline" size={20} color={COLORS.violetSoft} />
                )}
              </View>
              <Text style={styles.actionLabel}>Rescan</Text>
            </Pressable>

            <Pressable
              onPress={handleToggleShuffle}
              disabled={videos.length < 2}
              style={({ pressed }) => [
                styles.actionTile,
                shuffled && styles.actionTileActive,
                pressed && styles.tilePressed,
              ]}
            >
              <View style={[styles.actionIconWrap, shuffled && styles.actionIconActive]}>
                <Ionicons
                  name="shuffle"
                  size={20}
                  color={shuffled ? COLORS.textPrimary : COLORS.violetSoft}
                />
              </View>
              <Text style={[styles.actionLabel, shuffled && styles.actionLabelActive]}>
                {shuffled ? 'Shuffled' : 'Shuffle'}
              </Text>
            </Pressable>
          </View>

          {/* Collections Section */}
          <View style={styles.collectionsSection}>
            <View style={styles.collectionsHeader}>
              <Text style={styles.collectionsLabel}>COLLECTIONS</Text>
              <View style={styles.collectionsHeaderActions}>
                <Pressable
                  onPress={() => setCreateCollectionVisible(true)}
                  style={({ pressed }) => [styles.newCollectionBtn, pressed && styles.tilePressed]}
                >
                  <Ionicons name="add" size={14} color={COLORS.violetSoft} />
                  <Text style={styles.newCollectionText}>New</Text>
                </Pressable>
                {collections.length > 0 ? (
                  <Pressable
                    onPress={() => navigation.navigate('Collections')}
                    style={({ pressed }) => [pressed && styles.tilePressed]}
                  >
                    <Text style={styles.seeAllText}>See All</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>

            {collections.length === 0 ? (
              <Pressable
                onPress={() => setCreateCollectionVisible(true)}
                style={({ pressed }) => [styles.collectionsEmpty, pressed && styles.tilePressed]}
              >
                <View style={styles.collectionsEmptyIcon}>
                  <Ionicons name="albums-outline" size={19} color={COLORS.violetSoft} />
                </View>
                <View style={styles.collectionsEmptyBody}>
                  <Text style={styles.collectionsEmptyTitle}>Create a collection</Text>
                  <Text style={styles.collectionsEmptySubtitle}>
                    Group clips like Funny, Travel, or Watch Later — offline.
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={COLORS.textMuted} />
              </Pressable>
            ) : (
              <View style={styles.collectionsList}>
                {collections.slice(0, 4).map((col) => (
                  <Pressable
                    key={col.id}
                    onPress={() =>
                      navigation.navigate('CollectionDetail', { collectionId: col.id })
                    }
                    style={({ pressed }) => [styles.collectionItem, pressed && styles.tilePressed]}
                  >
                    <View style={styles.collectionItemIcon}>
                      <Ionicons name="albums" size={17} color={COLORS.violetSoft} />
                    </View>
                    <View style={styles.collectionItemBody}>
                      <Text style={styles.collectionItemName} numberOfLines={1}>
                        {col.name}
                      </Text>
                      <Text style={styles.collectionItemCount}>
                        {formatVideoCount(col.items.length)}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={COLORS.textMuted} />
                  </Pressable>
                ))}
              </View>
            )}
          </View>

          {/* Duplicate Detector Entry Card */}
          <Pressable
            onPress={() => navigation.navigate('DuplicateDetector')}
            disabled={!folderUri || videos.length === 0}
            style={({ pressed }) => [
              styles.duplicateCard,
              (!folderUri || videos.length === 0) && styles.btnDisabled,
              pressed && styles.tilePressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Open Duplicate Detector"
          >
            <View style={styles.duplicateIcon}>
              <Ionicons name="copy-outline" size={19} color={COLORS.violetSoft} />
            </View>
            <View style={styles.duplicateBody}>
              <Text style={styles.duplicateTitle}>Duplicate Detector</Text>
              <Text style={styles.duplicateSubtitle}>
                Find exact SHA-256 copies and reclaim storage
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={17} color={COLORS.textMuted} />
          </Pressable>

          <Text style={styles.taglineFooter}>{BRAND.tagline}</Text>
        </ScrollView>
      </SafeAreaView>

      <CollectionFormModal
        visible={createCollectionVisible}
        mode="create"
        onClose={() => setCreateCollectionVisible(false)}
        onSubmit={(name) => createCollection(name)}
      />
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
    height: 360,
  },
  safeArea: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 22,
    paddingTop: 10,
    paddingBottom: 14,
  },
  brandLockup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  brandTitle: {
    color: COLORS.textPrimary,
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    paddingHorizontal: 22,
    paddingTop: 12,
    paddingBottom: 28,
    gap: 16,
  },
  heroCard: {
    borderRadius: 28,
    padding: 24,
    borderWidth: 1,
    borderColor: COLORS.borderAccent,
    gap: 24,
    overflow: 'hidden',
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  folderPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: 'rgba(139, 92, 246, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(192, 132, 252, 0.25)',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    maxWidth: '72%',
  },
  folderPillText: {
    color: COLORS.textPrimary,
    fontSize: 12.5,
    fontWeight: '600',
  },
  offlineBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  offlineDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: COLORS.success,
  },
  offlineBadgeText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  countBlock: {
    gap: 4,
    paddingVertical: 4,
  },
  scanningRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
  },
  scanningText: {
    color: COLORS.textSecondary,
    fontSize: 16,
    fontWeight: '600',
  },
  countNumber: {
    color: COLORS.textPrimary,
    fontSize: 54,
    fontWeight: '800',
    letterSpacing: -1.8,
    lineHeight: 58,
  },
  countLabel: {
    color: COLORS.textSecondary,
    fontSize: 16,
    fontWeight: '500',
  },
  syncText: {
    marginTop: 6,
    color: COLORS.textMuted,
    fontSize: 12.5,
  },
  noticeText: {
    color: COLORS.violetSoft,
    fontSize: 12.5,
    marginTop: -12,
  },
  watchBtnWrap: {
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: COLORS.violetMid,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.36,
    shadowRadius: 18,
    elevation: 10,
  },
  watchBtn: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  watchBtnText: {
    color: COLORS.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  btnPressed: {
    transform: [{ scale: 0.98 }],
    opacity: 0.9,
  },
  btnDisabled: {
    opacity: 0.72,
  },
  alertCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    backgroundColor: COLORS.errorBg,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    borderRadius: 18,
    padding: 16,
  },
  alertBody: {
    flex: 1,
    gap: 3,
  },
  alertTitle: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  alertText: {
    color: '#FCA5A5',
    fontSize: 13,
    lineHeight: 18,
  },
  emptyCard: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    color: COLORS.textPrimary,
    fontSize: 15.5,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptyDesc: {
    color: COLORS.textSecondary,
    fontSize: 13.5,
    lineHeight: 19,
    textAlign: 'center',
  },
  diagText: {
    marginTop: 6,
    color: COLORS.textMuted,
    fontSize: 12,
    textAlign: 'center',
  },
  diagDetail: {
    color: COLORS.textMuted,
    fontSize: 11.5,
    textAlign: 'center',
    opacity: 0.85,
  },
  actionsGrid: {
    flexDirection: 'row',
    gap: 12,
  },
  actionTile: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 20,
    paddingVertical: 18,
    paddingHorizontal: 10,
    alignItems: 'center',
    gap: 10,
  },
  actionTileActive: {
    backgroundColor: COLORS.violetTint,
    borderColor: COLORS.borderAccent,
  },
  tilePressed: {
    opacity: 0.85,
    transform: [{ scale: 0.97 }],
  },
  actionIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: 'rgba(139, 92, 246, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionIconActive: {
    backgroundColor: COLORS.violet,
  },
  actionLabel: {
    color: COLORS.textSecondary,
    fontSize: 12.5,
    fontWeight: '600',
  },
  actionLabelActive: {
    color: COLORS.textPrimary,
  },
  collectionsSection: {
    marginTop: 6,
    gap: 10,
  },
  collectionsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  collectionsLabel: {
    color: COLORS.textMuted,
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 1.1,
  },
  collectionsHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  newCollectionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: COLORS.violetTint,
    borderWidth: 1,
    borderColor: 'rgba(192, 132, 252, 0.26)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  newCollectionText: {
    color: COLORS.violetSoft,
    fontSize: 12,
    fontWeight: '700',
  },
  seeAllText: {
    color: COLORS.textSecondary,
    fontSize: 12.5,
    fontWeight: '600',
  },
  collectionsEmpty: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 18,
    padding: 15,
  },
  collectionsEmptyIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: COLORS.violetTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  collectionsEmptyBody: {
    flex: 1,
    gap: 2,
  },
  collectionsEmptyTitle: {
    color: COLORS.textPrimary,
    fontSize: 14.5,
    fontWeight: '600',
  },
  collectionsEmptySubtitle: {
    color: COLORS.textMuted,
    fontSize: 12,
  },
  collectionsList: {
    gap: 8,
  },
  collectionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  collectionItemIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: COLORS.violetTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  collectionItemBody: {
    flex: 1,
    gap: 2,
  },
  collectionItemName: {
    color: COLORS.textPrimary,
    fontSize: 14.5,
    fontWeight: '600',
  },
  collectionItemCount: {
    color: COLORS.textMuted,
    fontSize: 12,
  },
  duplicateCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 14,
    marginTop: 4,
  },
  duplicateIcon: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: COLORS.violetTint,
    borderWidth: 1,
    borderColor: 'rgba(192, 132, 252, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  duplicateBody: {
    flex: 1,
    gap: 2,
  },
  duplicateTitle: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  duplicateSubtitle: {
    color: COLORS.textMuted,
    fontSize: 12,
  },
  taglineFooter: {
    marginTop: 18,
    color: COLORS.textMuted,
    fontSize: 12.5,
    textAlign: 'center',
    letterSpacing: 0.4,
  },
});
