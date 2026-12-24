/**
 * Caption helpers for ReelPlayer.
 *
 * ReelFlow does not invent captions or maintain a remote caption service.
 * Captions come solely from the video's associated `displayName` (derived from
 * the Android SAF document display name) or an optional future local caption field.
 */

const DEFAULT_EXPAND_CHAR_THRESHOLD = 38;

/**
 * Returns the exact caption string if non-empty (preserving original emojis,
 * internal spacing, and line breaks), or null when no caption exists.
 */
export function resolveVideoCaption(raw?: string | null): string | null {
  if (typeof raw !== 'string') return null;
  if (raw.trim().length === 0) return null;
  return raw;
}

/**
 * Returns true if the caption contains multiple lines (LF or CRLF).
 */
export function hasMultilineCaption(caption: string): boolean {
  return /\r?\n/.test(caption);
}

/**
 * Counts Unicode code points (handles emoji surrogate pairs cleanly without
 * over-counting astral-plane emojis as 2 characters).
 */
export function countCaptionCodePoints(text: string): number {
  return Array.from(text).length;
}

/**
 * Determines whether a caption should offer an expandable preview sheet.
 * Combines layout-measured line truncation (`measuredTruncated`) with multiline
 * and code-point length checks so long captions on Android are always tappable
 * even when `onTextLayout` collapses ellipsized single-line text.
 */
export function isCaptionExpandable(
  caption: string | null,
  measuredTruncated: boolean = false,
  charThreshold: number = DEFAULT_EXPAND_CHAR_THRESHOLD
): boolean {
  if (!caption) return false;
  if (measuredTruncated) return true;
  if (hasMultilineCaption(caption)) return true;
  return countCaptionCodePoints(caption) > charThreshold;
}
