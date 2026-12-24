import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCollectionsContext } from '../context/CollectionsContext';
import { useVideoFeedContext } from '../context/VideoFeedContext';
import {
  calculateSelectedSavingsBytes,
  DuplicateCacheStorage,
  type DuplicateCopy,
  type DuplicateGroup,
  type DuplicateScanProgress,
  type DuplicateScanResult,
  formatBytes,
  formatDurationMs,
  formatResolution,
  isDuplicateDetectorSupported,
  removeVideoFromDuplicateGroups,
  requestDuplicateScanCancel,
  runDuplicateScan,
  summarizeDuplicateGroups,
  verifyDuplicateCopyBeforeDelete,
} from '../services/duplicateDetection';
import { deleteVideoPermanently } from '../services/VideoDeletionService';
import { COLORS, GRADIENTS } from '../theme/colors';
import type { RootStackParamList } from '../types/video';
import { formatRelativeTime } from '../utils/videoUtils';

type Props = NativeStackScreenProps<RootStackParamList, 'DuplicateDetector'>;

const INITIAL_PROGRESS: DuplicateScanProgress = {
  phase: 'idle',
  current: 0,
  total: 0,
  currentFileName: '',
  bytesHashed: 0,
  candidatesFound: 0,
  cacheHits: 0,
};

export function DuplicateDetectorScreen({ navigation }: Props) {
  const {
    videos,
    folderUri,
    folderName,
    pickFolder,
    removeVideoById,
  } = useVideoFeedContext();
  const { removeVideoFromAllCollections } = useCollectionsContext();

  const [scanResult, setScanResult] = useState<DuplicateScanResult | null>(null);
  const [isLoadingCache, setIsLoadingCache] = useState(true);
  const [isScanning, setIsScanning] = useState(false);
  const [progress, setProgress] = useState<DuplicateScanProgress>(INITIAL_PROGRESS);
  const [scanError, setScanError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const [confirmVisible, setConfirmVisible] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteProgressText, setDeleteProgressText] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const cancelRef = useRef(false);
  const isMountedRef = useRef(true);
  const supported = isDuplicateDetectorSupported();

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      if (isMountedRef.current) {
        setToast((curr) => (curr === msg ? null : curr));
      }
    }, 3000);
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      cancelRef.current = true;
      void requestDuplicateScanCancel();
    };
  }, []);

  // Load cached results immediately when entering the screen
  useEffect(() => {
    let active = true;
    (async () => {
      if (!folderUri) {
        if (active) setIsLoadingCache(false);
        return;
      }
      const cached = await DuplicateCacheStorage.loadLastScan(folderUri);
      if (active) {
        setScanResult(cached);
        setIsLoadingCache(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [folderUri]);

  const liveVideoIds = useMemo(() => new Set(videos.map((v) => v.id)), [videos]);

  const groups = useMemo(() => {
    const raw = scanResult?.groups ?? [];
    if (liveVideoIds.size === 0) return raw;
    const filtered: DuplicateGroup[] = [];
    for (const group of raw) {
      const remaining = group.copies.filter((c) => liveVideoIds.has(c.video.id));
      if (remaining.length >= 2) {
        filtered.push(
          remaining.length === group.copies.length
            ? group
            : {
                ...group,
                copies: remaining,
                potentialSavingsBytes: remaining
                  .slice(1)
                  .reduce((sum, c) => sum + Math.max(0, c.size), 0),
              }
        );
      }
    }
    return filtered;
  }, [scanResult, liveVideoIds]);

  const displaySummary = useMemo(
    () => summarizeDuplicateGroups(groups),
    [groups]
  );

  const selectedSavingsBytes = useMemo(
    () => calculateSelectedSavingsBytes(groups, selectedIds),
    [groups, selectedIds]
  );

  const handleStartScan = useCallback(async () => {
    if (!folderUri || videos.length === 0) return;
    if (!supported) {
      setScanError(
        'Exact SHA-256 duplicate scanning requires the ReelFlow Android build with native SAF support.'
      );
      return;
    }

    cancelRef.current = false;
    setScanError(null);
    setSelectedIds(new Set());
    setIsScanning(true);
    setProgress({
      ...INITIAL_PROGRESS,
      phase: 'sizing',
      total: videos.length,
    });

    try {
      const result = await runDuplicateScan({
        folderUri,
        videos,
        isCancelled: () => cancelRef.current,
        onProgress: (next) => {
          if (isMountedRef.current && !cancelRef.current) {
            setProgress(next);
          }
        },
      });

      if (!isMountedRef.current) return;
      if (result.cancelled) {
        setProgress((prev) => ({ ...prev, phase: 'cancelled' }));
        showToast('Scan cancelled');
      } else {
        setScanResult(result);
        setProgress((prev) => ({ ...prev, phase: 'done' }));
        showToast(
          result.groups.length === 0
            ? 'No exact duplicates found'
            : `Found ${result.groups.length} duplicate group${result.groups.length === 1 ? '' : 's'}`
        );
      }
    } catch (err) {
      if (!isMountedRef.current) return;
      setScanError(
        err instanceof Error ? err.message : 'Unable to complete duplicate scan.'
      );
      setProgress((prev) => ({ ...prev, phase: 'error' }));
    } finally {
      if (isMountedRef.current) {
        setIsScanning(false);
      }
    }
  }, [folderUri, videos, supported, showToast]);

  const handleCancelScan = useCallback(async () => {
    cancelRef.current = true;
    await requestDuplicateScanCancel();
  }, []);

  const handleToggleCopy = useCallback(
    (group: DuplicateGroup, copy: DuplicateCopy) => {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (next.has(copy.video.id)) {
          next.delete(copy.video.id);
          return next;
        }

        // Prevent selecting every single copy of a group so at least 1 copy is retained
        const selectedInGroup = group.copies.filter((c) => next.has(c.video.id)).length;
        if (selectedInGroup >= group.copies.length - 1) {
          showToast('Keep at least 1 copy in each duplicate group');
          return prev;
        }

        next.add(copy.video.id);
        return next;
      });
    },
    [showToast]
  );

  const handleDeleteSelected = useCallback(async () => {
    const targets: Array<{ group: DuplicateGroup; copy: DuplicateCopy }> = [];
    for (const group of groups) {
      for (const copy of group.copies) {
        if (selectedIds.has(copy.video.id)) {
          targets.push({ group, copy });
        }
      }
    }
    if (targets.length === 0) return;

    setIsDeleting(true);
    let deletedCount = 0;
    let recoveredBytes = 0;
    let needsPermission = false;
    const errors: string[] = [];
    let nextGroups = groups;
    const nextSelected = new Set(selectedIds);

    for (let i = 0; i < targets.length; i += 1) {
      const { group, copy } = targets[i];
      setDeleteProgressText(`Verifying & deleting ${i + 1} of ${targets.length}…`);

      // Recheck file existence & SHA-256 hash immediately before deleting
      const recheck = await verifyDuplicateCopyBeforeDelete(copy.video.uri, group.hash);
      if (!recheck.ok) {
        if (recheck.reason === 'permission_denied') needsPermission = true;
        errors.push(`${copy.video.name}: ${recheck.message}`);
        continue;
      }

      const result = await deleteVideoPermanently(copy.video.uri);
      if (result.status === 'deleted') {
        deletedCount += 1;
        recoveredBytes += copy.size;
        nextSelected.delete(copy.video.id);
        removeVideoById(copy.video.id);
        removeVideoFromAllCollections(copy.video.id);
        nextGroups = removeVideoFromDuplicateGroups(nextGroups, copy.video.id);
      } else {
        if (result.status === 'permission_required') needsPermission = true;
        errors.push(`${copy.video.name}: ${result.message}`);
      }
    }

    setIsDeleting(false);
    setDeleteProgressText('');
    setConfirmVisible(false);
    setSelectedIds(nextSelected);

    if (scanResult && deletedCount > 0) {
      const summary = summarizeDuplicateGroups(nextGroups);
      const updated: DuplicateScanResult = {
        ...scanResult,
        groups: nextGroups,
        totalDuplicateFiles: summary.totalDuplicateFiles,
        totalPotentialSavingsBytes: summary.totalPotentialSavingsBytes,
      };
      setScanResult(updated);
      await DuplicateCacheStorage.saveLastScan(updated);
    }

    if (errors.length === 0) {
      showToast(
        `Deleted ${deletedCount} cop${deletedCount === 1 ? 'y' : 'ies'} • Freed ${formatBytes(recoveredBytes)}`
      );
    } else {
      const summaryLine =
        deletedCount > 0
          ? `Deleted ${deletedCount} cop${deletedCount === 1 ? 'y' : 'ies'} (${formatBytes(recoveredBytes)} freed).\n\n`
          : '';
      const buttons = needsPermission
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
      Alert.alert(
        deletedCount > 0 ? 'Partial Cleanup' : 'Could Not Delete Copies',
        `${summaryLine}${errors.slice(0, 3).join('\n')}${errors.length > 3 ? `\n+${errors.length - 3} more` : ''}`,
        buttons
      );
    }
  }, [
    groups,
    selectedIds,
    scanResult,
    removeVideoById,
    removeVideoFromAllCollections,
    pickFolder,
    showToast,
  ]);

  const progressRatio =
    progress.total > 0 ? Math.min(1, progress.current / progress.total) : 0;

  return (
    <View style={styles.root}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Pressable
            onPress={() => navigation.goBack()}
            style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Back"
          >
            <Ionicons name="chevron-back" size={22} color={COLORS.textPrimary} />
          </Pressable>
          <Text style={styles.headerTitle}>Duplicate Detector</Text>
          <Pressable
            disabled={isScanning || !folderUri || videos.length === 0}
            onPress={handleStartScan}
            style={({ pressed }) => [
              styles.iconBtn,
              (isScanning || !folderUri || videos.length === 0) && styles.disabled,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Scan for duplicates"
          >
            <Ionicons name="refresh-outline" size={20} color={COLORS.textPrimary} />
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={[
            styles.content,
            selectedIds.size > 0 && styles.contentWithBar,
          ]}
          showsVerticalScrollIndicator={false}
        >
          {/* Summary / Scan Hero Card */}
          <LinearGradient colors={GRADIENTS.cardViolet} style={styles.heroCard}>
            <View style={styles.badgeRow}>
              <View style={styles.enginePill}>
                <Ionicons name="shield-checkmark" size={12} color={COLORS.violetSoft} />
                <Text style={styles.enginePillText}>Exact Match • SHA-256</Text>
              </View>
              <Text style={styles.offlineText}>100% Local</Text>
            </View>

            {isScanning ? (
              <View style={styles.progressBlock}>
                <View style={styles.progressHeader}>
                  <ActivityIndicator size="small" color={COLORS.violetSoft} />
                  <Text style={styles.progressTitle}>
                    {progress.phase === 'sizing'
                      ? 'Checking file sizes…'
                      : progress.phase === 'hashing'
                        ? 'Hashing content (SHA-256)…'
                        : 'Extracting video previews…'}
                  </Text>
                </View>

                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressFill,
                      { width: `${Math.max(4, Math.round(progressRatio * 100))}%` },
                    ]}
                  />
                </View>

                <Text style={styles.progressMeta} numberOfLines={1}>
                  {progress.current}/{progress.total}
                  {progress.currentFileName ? ` • ${progress.currentFileName}` : ''}
                </Text>
                <Text style={styles.progressSub}>
                  {formatBytes(progress.bytesHashed)} hashed
                  {progress.cacheHits > 0 ? ` • ${progress.cacheHits} cached` : ''}
                </Text>

                <Pressable
                  onPress={handleCancelScan}
                  style={({ pressed }) => [styles.cancelScanBtn, pressed && styles.pressed]}
                >
                  <Ionicons name="stop-circle-outline" size={17} color={COLORS.error} />
                  <Text style={styles.cancelScanText}>Cancel Scan</Text>
                </Pressable>
              </View>
            ) : (
              <>
                <View style={styles.statsRow}>
                  <View style={styles.statBox}>
                    <Text style={styles.statNumber}>
                      {scanResult ? formatBytes(displaySummary.totalPotentialSavingsBytes) : '—'}
                    </Text>
                    <Text style={styles.statLabel}>Potential savings</Text>
                  </View>
                  <View style={styles.statDivider} />
                  <View style={styles.statBox}>
                    <Text style={styles.statNumber}>
                      {scanResult ? groups.length : '—'}
                    </Text>
                    <Text style={styles.statLabel}>
                      {groups.length === 1 ? 'Duplicate group' : 'Duplicate groups'}
                    </Text>
                  </View>
                </View>

                <Text style={styles.summaryMeta}>
                  {scanResult
                    ? `${scanResult.totalVideosScanned} scanned • ${displaySummary.totalDuplicateFiles} extra cop${displaySummary.totalDuplicateFiles === 1 ? 'y' : 'ies'} • ${formatRelativeTime(scanResult.scannedAt)}`
                    : folderUri
                      ? `Ready to scan ${videos.length} video${videos.length === 1 ? '' : 's'} in ${folderName || 'your folder'}`
                      : 'Select a video folder on Home to scan for duplicates.'}
                </Text>

                {scanResult && scanResult.inaccessibleCount > 0 ? (
                  <Text style={styles.warnMeta}>
                    {scanResult.inaccessibleCount} file{scanResult.inaccessibleCount === 1 ? '' : 's'} skipped (inaccessible
                    {scanResult.permissionErrorCount > 0
                      ? ` • ${scanResult.permissionErrorCount} permission error${scanResult.permissionErrorCount === 1 ? '' : 's'}`
                      : ''})
                  </Text>
                ) : null}

                <Pressable
                  disabled={!folderUri || videos.length === 0}
                  onPress={handleStartScan}
                  style={({ pressed }) => [
                    styles.scanBtnWrap,
                    (!folderUri || videos.length === 0) && styles.disabled,
                    pressed && styles.pressed,
                  ]}
                >
                  <LinearGradient
                    colors={GRADIENTS.accentHorizontal}
                    start={{ x: 0, y: 0.5 }}
                    end={{ x: 1, y: 0.5 }}
                    style={styles.scanBtn}
                  >
                    <Ionicons name="scan-outline" size={18} color={COLORS.textPrimary} />
                    <Text style={styles.scanBtnText}>
                      {scanResult ? 'Rescan Folder' : 'Start Scan'}
                    </Text>
                  </LinearGradient>
                </Pressable>
              </>
            )}
          </LinearGradient>

          {scanError ? (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle-outline" size={18} color={COLORS.error} />
              <Text style={styles.errorText}>{scanError}</Text>
            </View>
          ) : null}

          {toast ? (
            <View style={styles.toastBox}>
              <Ionicons name="checkmark-circle" size={16} color={COLORS.success} />
              <Text style={styles.toastText}>{toast}</Text>
            </View>
          ) : null}

          <Text style={styles.scopeNote}>
            Detects byte-identical videos only (SHA-256 streaming hash). Re-encoded or visually similar videos are not matched.
          </Text>

          {isLoadingCache ? (
            <View style={styles.emptyCard}>
              <ActivityIndicator color={COLORS.violetSoft} size="small" />
              <Text style={styles.emptyDesc}>Loading cached scan results…</Text>
            </View>
          ) : !isScanning && scanResult && groups.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="checkmark-circle-outline" size={32} color={COLORS.success} />
              <Text style={styles.emptyTitle}>No Exact Duplicates Found</Text>
              <Text style={styles.emptyDesc}>
                Every accessible video in {folderName || 'this folder'} has unique content.
              </Text>
            </View>
          ) : (
            groups.map((group) => (
              <View key={group.id} style={styles.groupCard}>
                <View style={styles.groupHeader}>
                  {group.thumbnailUri ? (
                    <Image
                      source={{ uri: group.thumbnailUri }}
                      style={styles.thumbnail}
                      resizeMode="cover"
                    />
                  ) : (
                    <View style={styles.thumbnailFallback}>
                      <Ionicons name="film-outline" size={22} color={COLORS.violetSoft} />
                    </View>
                  )}

                  <View style={styles.groupMeta}>
                    <View style={styles.groupTitleRow}>
                      <Text style={styles.groupCopies}>
                        {group.copies.length} identical copies
                      </Text>
                      <Text style={styles.groupSavings}>
                        Save {formatBytes(group.potentialSavingsBytes)}
                      </Text>
                    </View>
                    <Text style={styles.groupSpecs}>
                      {formatBytes(group.fileSize)} each • {formatResolution(group.width, group.height)} • {formatDurationMs(group.durationMs)}
                    </Text>
                    <Text style={styles.hashText} numberOfLines={1}>
                      SHA-256: {group.hash.slice(0, 18)}…
                    </Text>
                  </View>
                </View>

                <View style={styles.copyList}>
                  {group.copies.map((copy) => {
                    const checked = selectedIds.has(copy.video.id);
                    return (
                      <View
                        key={copy.video.id}
                        style={[styles.copyRow, checked && styles.copyRowSelected]}
                      >
                        <Pressable
                          onPress={() => handleToggleCopy(group, copy)}
                          style={styles.copySelectArea}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked }}
                        >
                          <Ionicons
                            name={checked ? 'checkbox' : 'square-outline'}
                            size={22}
                            color={checked ? COLORS.error : COLORS.textMuted}
                          />
                          <View style={styles.copyText}>
                            <Text style={styles.copyName} numberOfLines={1}>
                              {copy.video.name}
                            </Text>
                            <Text style={styles.copyMeta}>
                              {formatBytes(copy.size)}
                              {checked ? ' • Marked for deletion' : ''}
                            </Text>
                          </View>
                        </Pressable>

                        <Pressable
                          onPress={() =>
                            navigation.navigate('Reels', {
                              previewVideo: copy.video,
                              initialIndex: 0,
                            })
                          }
                          style={({ pressed }) => [styles.previewBtn, pressed && styles.pressed]}
                          accessibilityRole="button"
                          accessibilityLabel={`Preview ${copy.video.name}`}
                        >
                          <Ionicons name="play" size={14} color={COLORS.violetSoft} />
                          <Text style={styles.previewText}>Preview</Text>
                        </Pressable>
                      </View>
                    );
                  })}
                </View>
              </View>
            ))
          )}
        </ScrollView>

        {selectedIds.size > 0 ? (
          <View style={styles.cleanupBar}>
            <View style={styles.cleanupInfo}>
              <Text style={styles.cleanupTitle}>
                {selectedIds.size} selected to delete
              </Text>
              <Text style={styles.cleanupSub}>
                Reclaim {formatBytes(selectedSavingsBytes)}
              </Text>
            </View>
            <Pressable
              onPress={() => setConfirmVisible(true)}
              style={({ pressed }) => [styles.deleteBtn, pressed && styles.pressed]}
            >
              <Ionicons name="trash-outline" size={17} color={COLORS.textPrimary} />
              <Text style={styles.deleteBtnText}>Delete</Text>
            </Pressable>
          </View>
        ) : null}
      </SafeAreaView>

      <Modal
        visible={confirmVisible}
        transparent
        animationType="fade"
        onRequestClose={isDeleting ? () => {} : () => setConfirmVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={isDeleting ? undefined : () => setConfirmVisible(false)}
          />
          <View style={styles.modalCard}>
            <View style={styles.modalIcon}>
              <Ionicons name="trash-outline" size={24} color={COLORS.error} />
            </View>
            <Text style={styles.modalTitle}>Delete Selected Copies?</Text>
            <Text style={styles.modalDesc}>
              You are about to permanently delete {selectedIds.size} duplicate file{selectedIds.size === 1 ? '' : 's'} ({formatBytes(selectedSavingsBytes)}) from your device using Android SAF. Files are re-verified with SHA-256 before deletion. This cannot be undone.
            </Text>

            {isDeleting ? (
              <View style={styles.deletingRow}>
                <ActivityIndicator size="small" color={COLORS.violetSoft} />
                <Text style={styles.deletingText}>{deleteProgressText}</Text>
              </View>
            ) : (
              <View style={styles.modalActions}>
                <Pressable
                  onPress={() => setConfirmVisible(false)}
                  style={({ pressed }) => [styles.modalCancel, pressed && styles.pressed]}
                >
                  <Text style={styles.modalCancelText}>Cancel</Text>
                </Pressable>
                <Pressable
                  onPress={handleDeleteSelected}
                  style={({ pressed }) => [styles.modalDelete, pressed && styles.pressed]}
                >
                  <Text style={styles.modalDeleteText}>Delete Permanently</Text>
                </Pressable>
              </View>
            )}
          </View>
        </View>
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
    paddingTop: 8,
    paddingBottom: 14,
  },
  headerTitle: {
    color: COLORS.textPrimary,
    fontSize: 18,
    fontWeight: '700',
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    paddingHorizontal: 18,
    paddingTop: 4,
    paddingBottom: 32,
    gap: 12,
  },
  contentWithBar: {
    paddingBottom: 112,
  },
  heroCard: {
    borderRadius: 22,
    borderWidth: 1,
    borderColor: COLORS.borderAccent,
    padding: 18,
    gap: 14,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  enginePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(139, 92, 246, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(192, 132, 252, 0.25)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  enginePillText: {
    color: COLORS.textPrimary,
    fontSize: 11.5,
    fontWeight: '600',
  },
  offlineText: {
    color: COLORS.success,
    fontSize: 11.5,
    fontWeight: '600',
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statBox: {
    flex: 1,
    gap: 2,
  },
  statDivider: {
    width: 1,
    height: 36,
    backgroundColor: COLORS.border,
    marginHorizontal: 14,
  },
  statNumber: {
    color: COLORS.textPrimary,
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  statLabel: {
    color: COLORS.textMuted,
    fontSize: 12,
  },
  summaryMeta: {
    color: COLORS.textSecondary,
    fontSize: 12.5,
  },
  warnMeta: {
    color: COLORS.warning,
    fontSize: 12,
    marginTop: -6,
  },
  scanBtnWrap: {
    borderRadius: 14,
    overflow: 'hidden',
  },
  scanBtn: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  scanBtnText: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  progressBlock: {
    gap: 8,
  },
  progressHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  progressTitle: {
    color: COLORS.textPrimary,
    fontSize: 14.5,
    fontWeight: '600',
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: COLORS.violetBright,
    borderRadius: 3,
  },
  progressMeta: {
    color: COLORS.textSecondary,
    fontSize: 12.5,
  },
  progressSub: {
    color: COLORS.textMuted,
    fontSize: 12,
    marginTop: -4,
  },
  cancelScanBtn: {
    marginTop: 4,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.errorBg,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  cancelScanText: {
    color: COLORS.error,
    fontSize: 13,
    fontWeight: '600',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.errorBg,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    borderRadius: 14,
    padding: 12,
  },
  errorText: {
    flex: 1,
    color: '#FCA5A5',
    fontSize: 12.5,
    lineHeight: 18,
  },
  toastBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.successBg,
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.30)',
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  toastText: {
    color: COLORS.success,
    fontSize: 13,
    fontWeight: '600',
  },
  scopeNote: {
    color: COLORS.textMuted,
    fontSize: 11.5,
    lineHeight: 16,
    paddingHorizontal: 2,
  },
  emptyCard: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 20,
    padding: 26,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    color: COLORS.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  emptyDesc: {
    color: COLORS.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  groupCard: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 18,
    padding: 14,
    gap: 12,
  },
  groupHeader: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
  },
  thumbnail: {
    width: 62,
    height: 82,
    borderRadius: 10,
    backgroundColor: COLORS.surfaceElevated,
  },
  thumbnailFallback: {
    width: 62,
    height: 82,
    borderRadius: 10,
    backgroundColor: COLORS.violetTint,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupMeta: {
    flex: 1,
    gap: 4,
  },
  groupTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  groupCopies: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  groupSavings: {
    color: COLORS.violetSoft,
    fontSize: 12.5,
    fontWeight: '700',
  },
  groupSpecs: {
    color: COLORS.textSecondary,
    fontSize: 12.5,
  },
  hashText: {
    color: COLORS.textMuted,
    fontSize: 11,
    fontFamily: 'monospace',
  },
  copyList: {
    gap: 6,
  },
  copyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 13,
    paddingLeft: 10,
    paddingRight: 8,
    paddingVertical: 9,
    gap: 8,
  },
  copyRowSelected: {
    borderColor: COLORS.errorBorder,
    backgroundColor: 'rgba(248, 113, 113, 0.08)',
  },
  copySelectArea: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  copyText: {
    flex: 1,
    gap: 2,
  },
  copyName: {
    color: COLORS.textPrimary,
    fontSize: 13.5,
    fontWeight: '600',
  },
  copyMeta: {
    color: COLORS.textMuted,
    fontSize: 11.5,
  },
  previewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.violetTint,
    borderWidth: 1,
    borderColor: 'rgba(192, 132, 252, 0.24)',
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  previewText: {
    color: COLORS.violetSoft,
    fontSize: 12,
    fontWeight: '600',
  },
  cleanupBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#16161F',
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.45,
    shadowRadius: 16,
    elevation: 12,
  },
  cleanupInfo: {
    gap: 2,
  },
  cleanupTitle: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  cleanupSub: {
    color: COLORS.violetSoft,
    fontSize: 12,
    fontWeight: '600',
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#DC2626',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  deleteBtnText: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.76)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  modalCard: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    borderRadius: 24,
    padding: 22,
    alignItems: 'center',
    gap: 10,
  },
  modalIcon: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: COLORS.errorBg,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: {
    color: COLORS.textPrimary,
    fontSize: 18,
    fontWeight: '700',
  },
  modalDesc: {
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  deletingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
  },
  deletingText: {
    color: COLORS.textPrimary,
    fontSize: 13.5,
    fontWeight: '600',
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
    marginTop: 6,
  },
  modalCancel: {
    flex: 1,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
  },
  modalCancelText: {
    color: COLORS.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
  modalDelete: {
    flex: 1.35,
    backgroundColor: '#DC2626',
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
  },
  modalDeleteText: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.78,
    transform: [{ scale: 0.97 }],
  },
  disabled: {
    opacity: 0.5,
  },
});
