import React from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme/colors';

interface VideoOptionsSheetProps {
  visible: boolean;
  videoTitle: string;
  collectionCount: number;
  activeCollectionName?: string | null;
  onClose: () => void;
  onShareReel: () => void;
  onAddToCollection: () => void;
  onRemoveFromCollection?: () => void;
  onDeletePermanently: () => void;
  onOpenSettings?: () => void;
}

export function VideoOptionsSheet({
  visible,
  videoTitle,
  collectionCount,
  activeCollectionName,
  onClose,
  onShareReel,
  onAddToCollection,
  onRemoveFromCollection,
  onDeletePermanently,
  onOpenSettings,
}: VideoOptionsSheetProps) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <Text style={styles.videoTitle} numberOfLines={1}>
            {videoTitle}
          </Text>

          <View style={styles.group}>
            <Pressable
              onPress={() => {
                onClose();
                onShareReel();
              }}
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
            >
              <View style={styles.iconWrap}>
                <Ionicons name="share-social-outline" size={19} color={COLORS.violetSoft} />
              </View>
              <View style={styles.rowTextWrap}>
                <Text style={styles.rowTitle}>Share Reel</Text>
                <Text style={styles.rowSubtitle}>
                  Share original video via Android share sheet
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={17} color={COLORS.textMuted} />
            </Pressable>

            <View style={styles.divider} />

            <Pressable
              onPress={() => {
                onClose();
                onAddToCollection();
              }}
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
            >
              <View style={styles.iconWrap}>
                <Ionicons name="albums-outline" size={19} color={COLORS.violetSoft} />
              </View>
              <View style={styles.rowTextWrap}>
                <Text style={styles.rowTitle}>Add to Collection</Text>
                <Text style={styles.rowSubtitle}>
                  {collectionCount > 0
                    ? `Saved in ${collectionCount} collection${collectionCount === 1 ? '' : 's'}`
                    : 'Organize without moving the file'}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={17} color={COLORS.textMuted} />
            </Pressable>

            {activeCollectionName && onRemoveFromCollection ? (
              <>
                <View style={styles.divider} />
                <Pressable
                  onPress={() => {
                    onClose();
                    onRemoveFromCollection();
                  }}
                  style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
                >
                  <View style={styles.iconWrap}>
                    <Ionicons
                      name="remove-circle-outline"
                      size={19}
                      color={COLORS.textSecondary}
                    />
                  </View>
                  <View style={styles.rowTextWrap}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      Remove from {activeCollectionName}
                    </Text>
                    <Text style={styles.rowSubtitle}>
                      Keeps the video file on your device
                    </Text>
                  </View>
                </Pressable>
              </>
            ) : null}

            {onOpenSettings ? (
              <>
                <View style={styles.divider} />
                <Pressable
                  onPress={() => {
                    onClose();
                    onOpenSettings();
                  }}
                  style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
                >
                  <View style={styles.iconWrap}>
                    <Ionicons name="settings-outline" size={19} color={COLORS.textSecondary} />
                  </View>
                  <View style={styles.rowTextWrap}>
                    <Text style={styles.rowTitle}>Settings</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={17} color={COLORS.textMuted} />
                </Pressable>
              </>
            ) : null}
          </View>

          <View style={styles.group}>
            <Pressable
              onPress={() => {
                onClose();
                onDeletePermanently();
              }}
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
            >
              <View style={[styles.iconWrap, styles.dangerIconWrap]}>
                <Ionicons name="trash-outline" size={19} color={COLORS.error} />
              </View>
              <View style={styles.rowTextWrap}>
                <Text style={styles.dangerTitle}>Delete Permanently</Text>
                <Text style={styles.rowSubtitle}>
                  Removes the actual file from your device
                </Text>
              </View>
            </Pressable>
          </View>

          <Pressable
            onPress={onClose}
            style={({ pressed }) => [styles.cancelBtn, pressed && styles.rowPressed]}
          >
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.68)',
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
    gap: 12,
  },
  handle: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    marginBottom: 4,
  },
  videoTitle: {
    color: COLORS.textSecondary,
    fontSize: 13.5,
    fontWeight: '600',
    paddingHorizontal: 4,
    marginBottom: 2,
  },
  group: {
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 18,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  rowPressed: {
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: COLORS.violetTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dangerIconWrap: {
    backgroundColor: COLORS.errorBg,
  },
  rowTextWrap: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
  dangerTitle: {
    color: COLORS.error,
    fontSize: 15,
    fontWeight: '700',
  },
  rowSubtitle: {
    color: COLORS.textMuted,
    fontSize: 12,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: COLORS.border,
    marginLeft: 62,
  },
  cancelBtn: {
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 2,
  },
  cancelText: {
    color: COLORS.textSecondary,
    fontSize: 15,
    fontWeight: '600',
  },
});
