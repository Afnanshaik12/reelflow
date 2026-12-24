import React from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme/colors';
import type { DeleteVideoResult } from '../types/video';

interface DeleteVideoDialogProps {
  visible: boolean;
  videoTitle: string;
  isDeleting: boolean;
  result: DeleteVideoResult | null;
  onCancel: () => void;
  onConfirmDelete: () => void;
  onReconnectFolder?: () => void;
  onRemoveStaleReference?: () => void;
}

export function DeleteVideoDialog({
  visible,
  videoTitle,
  isDeleting,
  result,
  onCancel,
  onConfirmDelete,
  onReconnectFolder,
  onRemoveStaleReference,
}: DeleteVideoDialogProps) {
  const hasFailure = Boolean(result && result.status !== 'deleted');
  const needsWritePermission = result?.status === 'permission_required';
  const fileMissing = result?.status === 'not_found';

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={isDeleting ? () => {} : onCancel}
    >
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={isDeleting ? undefined : onCancel}
        />
        <View style={styles.card}>
          <View style={styles.iconWrap}>
            <Ionicons
              name={hasFailure ? 'alert-circle-outline' : 'trash-outline'}
              size={24}
              color={COLORS.error}
            />
          </View>

          <Text style={styles.title}>
            {hasFailure ? 'Could Not Delete Video' : 'Delete Video Permanently?'}
          </Text>

          <Text style={styles.fileName} numberOfLines={2}>
            {videoTitle}
          </Text>

          {hasFailure && result ? (
            <View style={styles.resultBox}>
              <Text style={styles.resultText}>{result.message}</Text>
            </View>
          ) : (
            <Text style={styles.description}>
              This will permanently delete the actual local video file from your device storage using Android Storage Access Framework. It will also be removed from ReelFlow collections. This cannot be undone.
            </Text>
          )}

          <View style={styles.actions}>
            {hasFailure ? (
              <>
                <Pressable
                  onPress={onCancel}
                  style={({ pressed }) => [styles.cancelBtn, pressed && styles.pressed]}
                >
                  <Text style={styles.cancelText}>Close</Text>
                </Pressable>

                {needsWritePermission && onReconnectFolder ? (
                  <Pressable
                    onPress={onReconnectFolder}
                    style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
                  >
                    <Text style={styles.primaryText}>Reconnect Folder</Text>
                  </Pressable>
                ) : fileMissing && onRemoveStaleReference ? (
                  <Pressable
                    onPress={onRemoveStaleReference}
                    style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
                  >
                    <Text style={styles.primaryText}>Remove Entry</Text>
                  </Pressable>
                ) : null}
              </>
            ) : (
              <>
                <Pressable
                  onPress={onCancel}
                  disabled={isDeleting}
                  style={({ pressed }) => [
                    styles.cancelBtn,
                    pressed && !isDeleting && styles.pressed,
                    isDeleting && styles.disabled,
                  ]}
                >
                  <Text style={styles.cancelText}>Cancel</Text>
                </Pressable>

                <Pressable
                  onPress={onConfirmDelete}
                  disabled={isDeleting}
                  style={({ pressed }) => [
                    styles.deleteBtn,
                    pressed && !isDeleting && styles.pressed,
                    isDeleting && styles.disabled,
                  ]}
                >
                  {isDeleting ? (
                    <ActivityIndicator size="small" color={COLORS.textPrimary} />
                  ) : (
                    <Text style={styles.deleteText}>Delete Permanently</Text>
                  )}
                </Pressable>
              </>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.76)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  card: {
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
  iconWrap: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: COLORS.errorBg,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  title: {
    color: COLORS.textPrimary,
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  fileName: {
    color: COLORS.textSecondary,
    fontSize: 13.5,
    fontWeight: '600',
    textAlign: 'center',
  },
  description: {
    color: COLORS.textMuted,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 2,
  },
  resultBox: {
    width: '100%',
    backgroundColor: COLORS.errorBg,
    borderWidth: 1,
    borderColor: COLORS.errorBorder,
    borderRadius: 14,
    padding: 12,
    marginTop: 2,
  },
  resultText: {
    color: '#FCA5A5',
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
    marginTop: 10,
  },
  cancelBtn: {
    flex: 1,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    color: COLORS.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
  deleteBtn: {
    flex: 1.35,
    backgroundColor: '#DC2626',
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteText: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  primaryBtn: {
    flex: 1.3,
    backgroundColor: COLORS.violet,
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.82,
    transform: [{ scale: 0.98 }],
  },
  disabled: {
    opacity: 0.7,
  },
});
