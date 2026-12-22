import React, { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';

interface ReelFlowLogoProps {
  size?: number;
  withGlow?: boolean;
}

/**
 * Original geometric ReelFlow mark:
 * A sleek rounded Play triangle intersected by a smooth upward-flowing S-ribbon,
 * communicating continuous vertical video scrolling and playback.
 */
export function ReelFlowLogo({ size = 84, withGlow = false }: ReelFlowLogoProps) {
  const rawId = useId();
  const idSuffix = rawId.replace(/[^a-zA-Z0-9]/g, '');
  const playGradId = `rfPlay_${idSuffix}`;
  const ribbonGradId = `rfRibbon_${idSuffix}`;
  const highlightGradId = `rfHigh_${idSuffix}`;

  return (
    <View style={[styles.wrap, { width: size, height: size }]}>
      {withGlow ? (
        <View
          pointerEvents="none"
          style={[
            styles.glow,
            {
              width: size * 1.15,
              height: size * 1.15,
              borderRadius: size * 0.6,
            },
          ]}
        />
      ) : null}
      <Svg width={size} height={size} viewBox="0 0 120 120" fill="none">
        <Defs>
          <LinearGradient id={playGradId} x1="20" y1="20" x2="100" y2="100" gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor="#7C3AED" />
            <Stop offset="0.55" stopColor="#A855F7" />
            <Stop offset="1" stopColor="#C084FC" />
          </LinearGradient>
          <LinearGradient id={ribbonGradId} x1="60" y1="104" x2="64" y2="14" gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor="#6D28D9" />
            <Stop offset="0.48" stopColor="#9333EA" />
            <Stop offset="1" stopColor="#D8B4FE" />
          </LinearGradient>
          <LinearGradient id={highlightGradId} x1="56" y1="88" x2="62" y2="26" gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.1" />
            <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity="0.92" />
            <Stop offset="1" stopColor="#F5F3FF" stopOpacity="0.35" />
          </LinearGradient>
        </Defs>

        {/* Rounded geometric Play frame */}
        <Path
          d="M36 27.5C36 22.9 41 20 45 22.4L91.5 54.9C95.3 57.5 95.3 63.1 91.5 65.7L45 97.6C41 100 36 97.1 36 92.5V27.5Z"
          stroke={`url(#${playGradId})`}
          strokeWidth="10.5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {/* Subtle shadow cut so the flowing ribbon clearly passes in front */}
        <Path
          d="M52 103C44 90 73 74 68 58C63 42 48 31 64 14"
          stroke="#080808"
          strokeWidth="18"
          strokeLinecap="round"
        />

        {/* Flowing upward swipe S-ribbon */}
        <Path
          d="M52 103C44 90 73 74 68 58C63 42 48 31 64 14"
          stroke={`url(#${ribbonGradId})`}
          strokeWidth="11.5"
          strokeLinecap="round"
        />

        {/* Specular highlight tracing the flow */}
        <Path
          d="M52.5 97C47 86.5 69 72.5 65 58.5C61 44.5 50 34 61.5 20"
          stroke={`url(#${highlightGradId})`}
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  glow: {
    position: 'absolute',
    backgroundColor: 'rgba(139, 92, 246, 0.22)',
    shadowColor: '#A855F7',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.65,
    shadowRadius: 30,
    elevation: 18,
  },
});
