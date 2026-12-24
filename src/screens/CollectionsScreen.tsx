import React, { useCallback, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { CollectionFormModal } from '../components/CollectionFormModal';
import { useCollectionsContext } from '../context/CollectionsContext';
import { COLORS } from '../theme/colors';
import type { RootStackParamList, VideoCollection } from '../types/video';
import { formatVideoCount } from '../utils/videoUtils';

type Props = NativeStackScreenProps<RootStackParamList, 'Collections'>;

export function CollectionsScreen({ navigation }: Props) {
  const {
    collections,
    createCollection,
    renameCollection,
    deleteCollection,
  } = useCollectionsContext();

  const [createVisible, setCreateVisible] = useState(false);
  const [renaming, setRenaming] = useState<VideoCollection | null>(null);

  const handleConfirmDelete = useCallback(
    (col: VideoCollection) => {
      Alert.alert(
        'Delete Collection?',
        `Remove "${col.name}" from ReelFlow? Your actual video files will NOT be deleted.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: () => deleteCollection(col.id),
          },
        ]
      );
    },
    [deleteCollection]
  );

  return (
    <View style={styles.root}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        {/* Header */}
        <View style={styles.header}>
          <Pressable
            onPress={() => navigation.goBack()}
            style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Back"
          >
            <Ionicons name="chevron-back" size={22} color={COLORS.textPrimary} />
          </Pressable>
          <Text style={styles.headerTitle}>Collections</Text>
          <Pressable
            onPress={() => setCreateVisible(true)}
            style={({ pressed }) => [styles.addBtn, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Create collection"
          >
            <Ionicons name="add" size={22} color={COLORS.textPrimary} />
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          {collections.length === 0 ? (
            <View style={styles.emptyCard}>
              <View style={styles.emptyIconWrap}>
                <Ionicons name="albums-outline" size={28} color={COLORS.violetSoft} />
              </View>
              <Text style={styles.emptyTitle}>No collections yet</Text>
              <Text style={styles.emptyDesc}>
                Organize videos into custom collections like Funny, Motivation, Travel, or Watch Later. Files stay safely in their original folders.
              </Text>
              <Pressable
                onPress={() => setCreateVisible(true)}
                style={({ pressed }) => [styles.createBtn, pressed && styles.pressed]}
              >
                <Ionicons name="add" size={18} color={COLORS.textPrimary} />
                <Text style={styles.createBtnText}>Create Collection</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.list}>
              {collections.map((col) => (
                <Pressable
                  key={col.id}
                  onPress={() =>
                    navigation.navigate('CollectionDetail', { collectionId: col.id })
                  }
                  style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
                >
                  <View style={styles.cardIcon}>
                    <Ionicons name="albums" size={20} color={COLORS.violetSoft} />
                  </View>

                  <View style={styles.cardBody}>
                    <Text style={styles.cardTitle} numberOfLines={1}>
                      {col.name}
                    </Text>
                    <Text style={styles.cardSubtitle}>
                      {formatVideoCount(col.items.length)}
                    </Text>
                  </View>

                  <View style={styles.cardActions}>
                    {col.items.length > 0 ? (
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          navigation.navigate('Reels', {
                            collectionId: col.id,
                            initialIndex: 0,
                          });
                        }}
                        style={({ pressed }) => [
                          styles.smallActionBtn,
                          styles.playBtn,
                          pressed && styles.pressed,
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel={`Play ${col.name}`}
                      >
                        <Ionicons name="play" size={15} color={COLORS.textPrimary} />
                      </Pressable>
                    ) : null}

                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation();
                        setRenaming(col);
                      }}
                      style={({ pressed }) => [
                        styles.smallActionBtn,
                        pressed && styles.pressed,
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={`Rename ${col.name}`}
                    >
                      <Ionicons
                        name="pencil-outline"
                        size={15}
                        color={COLORS.textSecondary}
                      />
                    </Pressable>

                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation();
                        handleConfirmDelete(col);
                      }}
                      style={({ pressed }) => [
                        styles.smallActionBtn,
                        pressed && styles.pressed,
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={`Delete ${col.name}`}
                    >
                      <Ionicons name="trash-outline" size={15} color={COLORS.error} />
                    </Pressable>
                  </View>
                </Pressable>
              ))}
            </View>
          )}

          <Text style={styles.footerNote}>
            Offline only • Video files are never moved or copied
          </Text>
        </ScrollView>
      </SafeAreaView>

      <CollectionFormModal
        visible={createVisible}
        mode="create"
        onClose={() => setCreateVisible(false)}
        onSubmit={(name) => createCollection(name)}
      />

      <CollectionFormModal
        visible={Boolean(renaming)}
        mode="rename"
        initialName={renaming?.name ?? ''}
        onClose={() => setRenaming(null)}
        onSubmit={(name) =>
          renaming
            ? renameCollection(renaming.id, name)
            : { ok: false, message: 'Collection not found.' }
        }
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
  addBtn: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: COLORS.violet,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    color: COLORS.textPrimary,
    fontSize: 18,
    fontWeight: '700',
  },
  content: {
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 32,
    gap: 14,
  },
  emptyCard: {
    marginTop: 28,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 24,
    padding: 28,
    alignItems: 'center',
    gap: 12,
  },
  emptyIconWrap: {
    width: 60,
    height: 60,
    borderRadius: 20,
    backgroundColor: COLORS.violetTint,
    borderWidth: 1,
    borderColor: COLORS.borderAccent,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    color: COLORS.textPrimary,
    fontSize: 17,
    fontWeight: '700',
  },
  emptyDesc: {
    color: COLORS.textSecondary,
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
  },
  createBtn: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.violet,
    paddingHorizontal: 20,
    paddingVertical: 13,
    borderRadius: 14,
  },
  createBtnText: {
    color: COLORS.textPrimary,
    fontSize: 14.5,
    fontWeight: '700',
  },
  list: {
    gap: 10,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  cardPressed: {
    backgroundColor: COLORS.surfaceElevated,
  },
  cardIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: COLORS.violetTint,
    borderWidth: 1,
    borderColor: 'rgba(192, 132, 252, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: {
    flex: 1,
    gap: 3,
  },
  cardTitle: {
    color: COLORS.textPrimary,
    fontSize: 15.5,
    fontWeight: '700',
  },
  cardSubtitle: {
    color: COLORS.textMuted,
    fontSize: 12.5,
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  smallActionBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playBtn: {
    backgroundColor: COLORS.violet,
    borderColor: COLORS.violetBright,
  },
  footerNote: {
    marginTop: 12,
    color: COLORS.textMuted,
    fontSize: 12,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.76,
    transform: [{ scale: 0.96 }],
  },
});
