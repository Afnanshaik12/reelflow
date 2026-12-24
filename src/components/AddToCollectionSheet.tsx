import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useCollectionsContext } from '../context/CollectionsContext';
import { MAX_COLLECTION_NAME_LENGTH } from '../services/CollectionsService';
import { COLORS } from '../theme/colors';
import type { VideoItem } from '../types/video';
import { formatVideoCount } from '../utils/videoUtils';

interface AddToCollectionSheetProps {
  visible: boolean;
  video: VideoItem | null;
  sourceFolderUri?: string | null;
  onClose: () => void;
  onFeedback?: (message: string) => void;
}

export function AddToCollectionSheet({
  visible,
  video,
  sourceFolderUri,
  onClose,
  onFeedback,
}: AddToCollectionSheetProps) {
  const {
    collections,
    createCollection,
    addVideoToCollection,
    toggleVideoInCollection,
  } = useCollectionsContext();

  const [newName, setNewName] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setNewName('');
      setCreateError(null);
      setShowCreate(collections.length === 0);
    }
  }, [visible, collections.length]);

  const handleToggle = (collectionId: string, collectionName: string) => {
    if (!video) return;
    const added = toggleVideoInCollection(collectionId, video, sourceFolderUri);
    onFeedback?.(
      added
        ? `Added to ${collectionName}`
        : `Removed from ${collectionName}`
    );
  };

  const handleCreateAndAdd = () => {
    if (!video) return;
    const result = createCollection(newName);
    if (!result.ok) {
      setCreateError(result.message);
      return;
    }
    if (result.collection) {
      addVideoToCollection(result.collection.id, video, sourceFolderUri);
      onFeedback?.(`Added to ${result.collection.name}`);
    }
    setNewName('');
    setCreateError(null);
    setShowCreate(false);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.backdrop}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <View style={styles.headerText}>
              <Text style={styles.title}>Add to Collection</Text>
              <Text style={styles.subtitle} numberOfLines={1}>
                {video?.displayName ?? 'Select collections'}
              </Text>
            </View>
            <Pressable
              onPress={() => {
                setShowCreate((prev) => !prev);
                setCreateError(null);
              }}
              style={({ pressed }) => [styles.newToggleBtn, pressed && styles.pressed]}
            >
              <Ionicons
                name={showCreate ? 'close' : 'add'}
                size={16}
                color={COLORS.violetSoft}
              />
              <Text style={styles.newToggleText}>
                {showCreate ? 'Close' : 'New'}
              </Text>
            </Pressable>
          </View>

          {showCreate ? (
            <View style={styles.createBox}>
              <View style={styles.createRow}>
                <TextInput
                  value={newName}
                  onChangeText={(text) => {
                    setNewName(text);
                    if (createError) setCreateError(null);
                  }}
                  placeholder="Collection name (e.g. Funny, Travel)"
                  placeholderTextColor={COLORS.textMuted}
                  maxLength={MAX_COLLECTION_NAME_LENGTH}
                  autoFocus={collections.length === 0}
                  returnKeyType="done"
                  onSubmitEditing={handleCreateAndAdd}
                  style={styles.input}
                />
                <Pressable
                  onPress={handleCreateAndAdd}
                  style={({ pressed }) => [styles.createBtn, pressed && styles.pressed]}
                >
                  <Text style={styles.createBtnText}>Add</Text>
                </Pressable>
              </View>
              {createError ? (
                <Text style={styles.errorText}>{createError}</Text>
              ) : null}
            </View>
          ) : null}

          <ScrollView
            style={styles.list}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
          >
            {collections.length === 0 ? (
              <View style={styles.emptyState}>
                <Ionicons name="albums-outline" size={28} color={COLORS.textMuted} />
                <Text style={styles.emptyTitle}>No collections yet</Text>
                <Text style={styles.emptySubtitle}>
                  Create one above to save this video offline without moving the file.
                </Text>
              </View>
            ) : (
              collections.map((col) => {
                const isMember = video
                  ? col.items.some(
                      (item) => item.id === video.id || item.uri === video.uri
                    )
                  : false;
                return (
                  <Pressable
                    key={col.id}
                    onPress={() => handleToggle(col.id, col.name)}
                    style={({ pressed }) => [
                      styles.collectionRow,
                      isMember && styles.collectionRowActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <View
                      style={[
                        styles.collectionIcon,
                        isMember && styles.collectionIconActive,
                      ]}
                    >
                      <Ionicons
                        name={isMember ? 'albums' : 'albums-outline'}
                        size={18}
                        color={isMember ? COLORS.textPrimary : COLORS.violetSoft}
                      />
                    </View>
                    <View style={styles.collectionText}>
                      <Text style={styles.collectionName} numberOfLines={1}>
                        {col.name}
                      </Text>
                      <Text style={styles.collectionCount}>
                        {formatVideoCount(col.items.length)}
                      </Text>
                    </View>
                    <Ionicons
                      name={isMember ? 'checkmark-circle' : 'ellipse-outline'}
                      size={22}
                      color={isMember ? COLORS.violetBright : COLORS.textMuted}
                    />
                  </Pressable>
                );
              })
            )}
          </ScrollView>

          <Pressable
            onPress={onClose}
            style={({ pressed }) => [styles.doneBtn, pressed && styles.pressed]}
          >
            <Text style={styles.doneBtnText}>Done</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 28,
    maxHeight: '78%',
    gap: 12,
  },
  handle: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 2,
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: 18,
    fontWeight: '700',
  },
  subtitle: {
    color: COLORS.textMuted,
    fontSize: 12.5,
  },
  newToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.violetTint,
    borderWidth: 1,
    borderColor: 'rgba(192, 132, 252, 0.28)',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  newToggleText: {
    color: COLORS.violetSoft,
    fontSize: 12.5,
    fontWeight: '700',
  },
  createBox: {
    gap: 6,
  },
  createRow: {
    flexDirection: 'row',
    gap: 8,
  },
  input: {
    flex: 1,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.borderAccent,
    borderRadius: 13,
    paddingHorizontal: 13,
    paddingVertical: 11,
    color: COLORS.textPrimary,
    fontSize: 14.5,
  },
  createBtn: {
    backgroundColor: COLORS.violet,
    borderRadius: 13,
    paddingHorizontal: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  createBtnText: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  errorText: {
    color: COLORS.error,
    fontSize: 12,
    paddingHorizontal: 2,
  },
  list: {
    maxHeight: 320,
  },
  listContent: {
    gap: 8,
    paddingVertical: 2,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 24,
    paddingHorizontal: 16,
    gap: 6,
  },
  emptyTitle: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  emptySubtitle: {
    color: COLORS.textMuted,
    fontSize: 12.5,
    textAlign: 'center',
    lineHeight: 18,
  },
  collectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    paddingHorizontal: 13,
    paddingVertical: 12,
  },
  collectionRowActive: {
    borderColor: COLORS.borderAccent,
    backgroundColor: 'rgba(139, 92, 246, 0.14)',
  },
  collectionIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: COLORS.violetTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  collectionIconActive: {
    backgroundColor: COLORS.violet,
  },
  collectionText: {
    flex: 1,
    gap: 2,
  },
  collectionName: {
    color: COLORS.textPrimary,
    fontSize: 14.5,
    fontWeight: '600',
  },
  collectionCount: {
    color: COLORS.textMuted,
    fontSize: 12,
  },
  doneBtn: {
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
  },
  doneBtnText: {
    color: COLORS.textPrimary,
    fontSize: 14.5,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.82,
    transform: [{ scale: 0.98 }],
  },
});
