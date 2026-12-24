import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useIsFocused } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { CollectionFormModal } from '../components/CollectionFormModal';
import { DeleteVideoDialog } from '../components/DeleteVideoDialog';
import { useCollectionsContext } from '../context/CollectionsContext';
import { useVideoFeedContext } from '../context/VideoFeedContext';
import { deleteVideoPermanently } from '../services/VideoDeletionService';
import { COLORS, GRADIENTS } from '../theme/colors';
import type {
  DeleteVideoResult,
  ResolvedCollectionVideo,
  RootStackParamList,
  VideoItem,
} from '../types/video';
import { formatVideoCount } from '../utils/videoUtils';

type Props = NativeStackScreenProps<RootStackParamList, 'CollectionDetail'>;

export function CollectionDetailScreen({ navigation, route }: Props) {
  const { collectionId } = route.params;
  const isFocused = useIsFocused();

  const { videos: scannedVideos, removeVideoById, pickFolder } = useVideoFeedContext();
  const {
    collections,
    validatingCollectionIds,
    renameCollection,
    deleteCollection,
    removeVideoFromCollection,
    removeVideoFromAllCollections,
    revalidateCollection,
    resolveCollection,
  } = useCollectionsContext();

  const collection = useMemo(
    () => collections.find((c) => c.id === collectionId) ?? null,
    [collections, collectionId]
  );

  const scannedVideosById = useMemo(() => {
    const map = new Map<string, VideoItem>();
    for (const v of scannedVideos) {
      map.set(v.id, v);
      map.set(v.uri, v);
    }
    return map;
  }, [scannedVideos]);

  const resolvedVideos = useMemo(
    () => (collection ? resolveCollection(collection.id, scannedVideosById) : []),
    [collection, resolveCollection, scannedVideosById]
  );

  const playableVideos = useMemo(
    () =>
      resolvedVideos.filter(
        (entry) => entry.status === 'available' || entry.status === 'unknown'
      ),
    [resolvedVideos]
  );

  const unavailableCount = resolvedVideos.length - playableVideos.length;
  const isValidating = Boolean(validatingCollectionIds[collectionId]);

  const [renameVisible, setRenameVisible] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ResolvedCollectionVideo | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteResult, setDeleteResult] = useState<DeleteVideoResult | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2600);
  }, []);

  // Revalidate stored URI permissions whenever this collection is opened or refocused
  useEffect(() => {
    if (isFocused && collection) {
      void revalidateCollection(collection.id);
    }
  }, [isFocused, collection?.id, revalidateCollection]);

  const handleDeleteCollection = useCallback(() => {
    if (!collection) return;
    Alert.alert(
      'Delete Collection?',
      `Remove "${collection.name}" from ReelFlow? Your actual video files will NOT be deleted.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            deleteCollection(collection.id);
            navigation.goBack();
          },
        },
      ]
    );
  }, [collection, deleteCollection, navigation]);

  const handleConfirmDeleteFile = useCallback(async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    setDeleteResult(null);
    const result = await deleteVideoPermanently(deleteTarget.video.uri);
    setIsDeleting(false);

    if (result.status === 'deleted') {
      removeVideoById(deleteTarget.video.id);
      removeVideoFromAllCollections(deleteTarget.video.id);
      setDeleteTarget(null);
      setDeleteResult(null);
      showToast('Video permanently deleted');
    } else {
      setDeleteResult(result);
    }
  }, [deleteTarget, removeVideoById, removeVideoFromAllCollections, showToast]);

  const handleRemoveStaleEntry = useCallback(() => {
    if (!deleteTarget) return;
    removeVideoById(deleteTarget.video.id);
    removeVideoFromAllCollections(deleteTarget.video.id);
    setDeleteTarget(null);
    setDeleteResult(null);
    showToast('Removed unavailable entry');
  }, [deleteTarget, removeVideoById, removeVideoFromAllCollections, showToast]);

  const handleReconnectFolder = useCallback(async () => {
    setDeleteTarget(null);
    setDeleteResult(null);
    const res = await pickFolder();
    if (res.ok && collection) {
      await revalidateCollection(collection.id);
      showToast('Folder permissions updated');
    }
  }, [pickFolder, collection, revalidateCollection, showToast]);

  if (!collection) {
    return (
      <View style={styles.root}>
        <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
          <View style={styles.header}>
            <Pressable
              onPress={() => navigation.goBack()}
              style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
            >
              <Ionicons name="chevron-back" size={22} color={COLORS.textPrimary} />
            </Pressable>
            <Text style={styles.headerTitle}>Collection</Text>
            <View style={styles.headerSpacer} />
          </View>
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>Collection not found</Text>
            <Text style={styles.emptyDesc}>
              This collection may have been deleted.
            </Text>
          </View>
        </SafeAreaView>
      </View>
    );
  }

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
          <Text style={styles.headerTitle} numberOfLines={1}>
            {collection.name}
          </Text>
          <View style={styles.headerRight}>
            <Pressable
              onPress={() => setRenameVisible(true)}
              style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Rename collection"
            >
              <Ionicons name="pencil-outline" size={18} color={COLORS.textPrimary} />
            </Pressable>
            <Pressable
              onPress={handleDeleteCollection}
              style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Delete collection"
            >
              <Ionicons name="trash-outline" size={18} color={COLORS.error} />
            </Pressable>
          </View>
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          {/* Summary + Play button */}
          <LinearGradient colors={GRADIENTS.cardViolet} style={styles.heroCard}>
            <View style={styles.heroStats}>
              <Text style={styles.countText}>
                {formatVideoCount(collection.items.length)}
              </Text>
              <View style={styles.statusRow}>
                {isValidating ? (
                  <>
                    <ActivityIndicator size="small" color={COLORS.violetSoft} />
                    <Text style={styles.statusText}>Checking file access…</Text>
                  </>
                ) : unavailableCount > 0 ? (
                  <Text style={styles.warnText}>
                    {playableVideos.length} playable • {unavailableCount} unavailable
                  </Text>
                ) : (
                  <Text style={styles.statusText}>
                    Stored as offline URI references
                  </Text>
                )}
              </View>
            </View>

            {playableVideos.length > 0 ? (
              <Pressable
                onPress={() =>
                  navigation.navigate('Reels', {
                    collectionId: collection.id,
                    initialIndex: 0,
                  })
                }
                style={({ pressed }) => [styles.playBtnWrap, pressed && styles.pressed]}
              >
                <LinearGradient
                  colors={GRADIENTS.accentHorizontal}
                  start={{ x: 0, y: 0.5 }}
                  end={{ x: 1, y: 0.5 }}
                  style={styles.playBtn}
                >
                  <Ionicons name="play" size={18} color={COLORS.textPrimary} />
                  <Text style={styles.playBtnText}>Play Collection</Text>
                </LinearGradient>
              </Pressable>
            ) : null}
          </LinearGradient>

          {toast ? (
            <View style={styles.toast}>
              <Ionicons name="checkmark-circle" size={16} color={COLORS.success} />
              <Text style={styles.toastText}>{toast}</Text>
            </View>
          ) : null}

          {unavailableCount > 0 ? (
            <View style={styles.noticeBox}>
              <Ionicons name="alert-circle-outline" size={18} color={COLORS.warning} />
              <Text style={styles.noticeText}>
                Some videos were deleted, moved, or lost folder permission. Reconnect the folder or remove unavailable entries.
              </Text>
            </View>
          ) : null}

          {resolvedVideos.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="film-outline" size={28} color={COLORS.textMuted} />
              <Text style={styles.emptyTitle}>This collection is empty</Text>
              <Text style={styles.emptyDesc}>
                Open any video in the player, tap the menu button (⋮), and choose “Add to Collection”.
              </Text>
            </View>
          ) : (
            <View style={styles.list}>
              {resolvedVideos.map((entry) => {
                const isUnavailable =
                  entry.status === 'missing' || entry.status === 'permission_denied';
                const playableIndex = playableVideos.findIndex(
                  (p) => p.video.id === entry.video.id
                );

                return (
                  <View
                    key={entry.ref.id}
                    style={[
                      styles.videoRow,
                      isUnavailable && styles.videoRowUnavailable,
                    ]}
                  >
                    <Pressable
                      disabled={isUnavailable}
                      onPress={() => {
                        if (playableIndex >= 0) {
                          navigation.navigate('Reels', {
                            collectionId: collection.id,
                            initialIndex: playableIndex,
                          });
                        }
                      }}
                      style={styles.videoMain}
                    >
                      <View
                        style={[
                          styles.videoIcon,
                          isUnavailable && styles.videoIconUnavailable,
                        ]}
                      >
                        <Ionicons
                          name={
                            entry.status === 'missing'
                              ? 'ban-outline'
                              : entry.status === 'permission_denied'
                                ? 'lock-closed-outline'
                                : 'play'
                          }
                          size={16}
                          color={
                            isUnavailable ? COLORS.warning : COLORS.violetSoft
                          }
                        />
                      </View>
                      <View style={styles.videoInfo}>
                        <Text
                          style={[
                            styles.videoTitle,
                            isUnavailable && styles.videoTitleUnavailable,
                          ]}
                          numberOfLines={1}
                        >
                          {entry.video.displayName}
                        </Text>
                        <Text style={styles.videoMeta} numberOfLines={1}>
                          {entry.status === 'missing'
                            ? 'File missing or deleted on device'
                            : entry.status === 'permission_denied'
                              ? 'Permission needed — reconnect folder'
                              : entry.video.name}
                        </Text>
                      </View>
                    </Pressable>

                    <View style={styles.rowActions}>
                      <Pressable
                        onPress={() => {
                          removeVideoFromCollection(collection.id, entry.ref.id);
                          showToast(`Removed from ${collection.name}`);
                        }}
                        style={({ pressed }) => [
                          styles.rowActionBtn,
                          pressed && styles.pressed,
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel="Remove from collection"
                      >
                        <Ionicons
                          name="remove-circle-outline"
                          size={18}
                          color={COLORS.textSecondary}
                        />
                      </Pressable>

                      {!isUnavailable ? (
                        <Pressable
                          onPress={() => {
                            setDeleteResult(null);
                            setDeleteTarget(entry);
                          }}
                          style={({ pressed }) => [
                            styles.rowActionBtn,
                            pressed && styles.pressed,
                          ]}
                          accessibilityRole="button"
                          accessibilityLabel="Delete permanently"
                        >
                          <Ionicons
                            name="trash-outline"
                            size={17}
                            color={COLORS.error}
                          />
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </ScrollView>
      </SafeAreaView>

      <CollectionFormModal
        visible={renameVisible}
        mode="rename"
        initialName={collection.name}
        onClose={() => setRenameVisible(false)}
        onSubmit={(name) => renameCollection(collection.id, name)}
      />

      <DeleteVideoDialog
        visible={Boolean(deleteTarget)}
        videoTitle={deleteTarget?.video.displayName ?? ''}
        isDeleting={isDeleting}
        result={deleteResult}
        onCancel={() => {
          setDeleteTarget(null);
          setDeleteResult(null);
        }}
        onConfirmDelete={handleConfirmDeleteFile}
        onReconnectFolder={handleReconnectFolder}
        onRemoveStaleReference={handleRemoveStaleEntry}
      />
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
    gap: 10,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerSpacer: {
    width: 40,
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
  headerTitle: {
    flex: 1,
    color: COLORS.textPrimary,
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  content: {
    paddingHorizontal: 18,
    paddingTop: 6,
    paddingBottom: 32,
    gap: 14,
  },
  heroCard: {
    borderRadius: 22,
    borderWidth: 1,
    borderColor: COLORS.borderAccent,
    padding: 20,
    gap: 16,
  },
  heroStats: {
    gap: 4,
  },
  countText: {
    color: COLORS.textPrimary,
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusText: {
    color: COLORS.textMuted,
    fontSize: 12.5,
  },
  warnText: {
    color: COLORS.warning,
    fontSize: 12.5,
    fontWeight: '600',
  },
  playBtnWrap: {
    borderRadius: 14,
    overflow: 'hidden',
  },
  playBtn: {
    height: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  playBtnText: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.successBg,
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.30)',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  toastText: {
    color: COLORS.success,
    fontSize: 13,
    fontWeight: '600',
  },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: 'rgba(251, 191, 36, 0.10)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.28)',
    borderRadius: 14,
    padding: 13,
  },
  noticeText: {
    flex: 1,
    color: '#FDE68A',
    fontSize: 12.5,
    lineHeight: 18,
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
    fontSize: 15.5,
    fontWeight: '700',
  },
  emptyDesc: {
    color: COLORS.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  list: {
    gap: 9,
  },
  videoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    paddingLeft: 12,
    paddingRight: 8,
    paddingVertical: 11,
    gap: 8,
  },
  videoRowUnavailable: {
    borderColor: 'rgba(251, 191, 36, 0.26)',
    backgroundColor: 'rgba(24, 20, 14, 0.72)',
  },
  videoMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  videoIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: COLORS.violetTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoIconUnavailable: {
    backgroundColor: 'rgba(251, 191, 36, 0.14)',
  },
  videoInfo: {
    flex: 1,
    gap: 2,
  },
  videoTitle: {
    color: COLORS.textPrimary,
    fontSize: 14.5,
    fontWeight: '600',
  },
  videoTitleUnavailable: {
    color: COLORS.textSecondary,
  },
  videoMeta: {
    color: COLORS.textMuted,
    fontSize: 12,
  },
  rowActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  rowActionBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.76,
    transform: [{ scale: 0.96 }],
  },
});
