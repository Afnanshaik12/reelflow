export const COLORS = {
  // Core dark canvas
  bg: '#080808',
  bgPure: '#000000',
  surface: '#111116',
  surfaceElevated: '#181822',
  surfaceGlass: 'rgba(18, 18, 24, 0.72)',

  // Subtle hairlines
  border: 'rgba(255, 255, 255, 0.09)',
  borderSubtle: 'rgba(255, 255, 255, 0.05)',
  borderAccent: 'rgba(168, 85, 247, 0.42)',

  // Typography
  textPrimary: '#FFFFFF',
  textSecondary: 'rgba(255, 255, 255, 0.68)',
  textMuted: 'rgba(255, 255, 255, 0.44)',

  // Electric violet brand accents
  violetDeep: '#6D28D9',
  violet: '#7C3AED',
  violetMid: '#8B5CF6',
  violetBright: '#A855F7',
  violetSoft: '#C084FC',
  violetGlow: 'rgba(139, 92, 246, 0.28)',
  violetTint: 'rgba(139, 92, 246, 0.14)',

  // Status
  error: '#F87171',
  errorBg: 'rgba(248, 113, 113, 0.12)',
  errorBorder: 'rgba(248, 113, 113, 0.30)',
  success: '#34D399',
  successBg: 'rgba(52, 211, 153, 0.12)',
  warning: '#FBBF24',
} as const;

export const GRADIENTS = {
  accent: ['#6D28D9', '#8B5CF6', '#A855F7'] as const,
  accentHorizontal: ['#7C3AED', '#A855F7', '#C084FC'] as const,
  ambientTop: ['rgba(124, 58, 237, 0.26)', 'rgba(139, 92, 246, 0.08)', 'rgba(8, 8, 8, 0)'] as const,
  cardViolet: ['rgba(124, 58, 237, 0.22)', 'rgba(17, 17, 22, 0.96)'] as const,
  reelTopScrim: ['rgba(0, 0, 0, 0.58)', 'rgba(0, 0, 0, 0.18)', 'rgba(0, 0, 0, 0)'] as const,
  reelBottomScrim: ['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0.26)', 'rgba(0, 0, 0, 0.68)'] as const,
  progressFill: ['#8B5CF6', '#C084FC', '#FFFFFF'] as const,
} as const;

export const BRAND = {
  name: 'ReelFlow',
  tagline: 'Your Reels. Your Flow.',
  version: '1.0.0',
  packageName: 'com.saveflow.app',
} as const;
