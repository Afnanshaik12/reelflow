import { Platform } from 'react-native';
import {
  isNativeSafAvailable,
  nativeShareVideoAsync,
  type NativeSafShareStatus,
} from '../../modules/reelflow-saf';
import type { VideoItem } from '../types/video';

export interface ShareVideoResult {
  status: NativeSafShareStatus;
  usedTempCopy: boolean;
  message: string;
}

/**
 * Shares the actual local video file through Android's native share sheet using a
 * content:// URI with temporary read permission. Never compresses, uploads, or exposes
 * private filesystem paths.
 */
export async function shareReelVideo(video: VideoItem): Promise<ShareVideoResult> {
  const uri = video?.uri?.trim();
  if (!uri) {
    return {
      status: 'failed',
      usedTempCopy: false,
      message: 'Invalid video reference.',
    };
  }

  if (Platform.OS !== 'android') {
    return {
      status: 'unsupported',
      usedTempCopy: false,
      message: 'Video sharing via Android share sheet is supported on Android devices.',
    };
  }

  if (!isNativeSafAvailable()) {
    return {
      status: 'unsupported',
      usedTempCopy: false,
      message:
        'Share Reel requires the ReelFlow Android build with native SAF sharing support.',
    };
  }

  try {
    const result = await nativeShareVideoAsync(
      uri,
      video.mimeType ?? null,
      video.displayName || video.name
    );
    if (!result) {
      return {
        status: 'unsupported',
        usedTempCopy: false,
        message: 'Share Reel is unavailable in this build. Please install the latest APK.',
      };
    }
    return result;
  } catch (error) {
    return {
      status: 'failed',
      usedTempCopy: false,
      message:
        error instanceof Error ? error.message : 'Unable to open Android share sheet.',
    };
  }
}
