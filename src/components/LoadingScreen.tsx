/**
 * LoadingScreen.tsx — Shown while engine bootstraps on first launch
 */

import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Animated } from 'react-native';
import { COLORS, FONTS } from '../shared/theme';

interface Props {
  pairs:   number;
  streams: number;
}

export default function LoadingScreen({ pairs, streams }: Props) {
  const pulse = useRef(new Animated.Value(0.4)).current;

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1,   duration: 800, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.4, duration: 800, useNativeDriver: true }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [pulse]);

  const pct = pairs > 0 ? Math.min(100, Math.round((streams / (pairs * 4)) * 100)) : 0;

  return (
    <View style={s.container}>
      <Animated.Text style={[s.logo, { opacity: pulse }]}>📊</Animated.Text>
      <Text style={s.title}>Crypto Signal Pro</Text>
      <Text style={s.subtitle}>Loading market data…</Text>

      {/* Progress bar */}
      <View style={s.progressBg}>
        <View style={[s.progressFill, { width: `${pct}%` }]} />
      </View>
      <Text style={s.progressLabel}>
        {streams} / {pairs * 4} streams loaded ({pct}%)
      </Text>

      <Text style={s.hint}>
        Fetching {pairs} pairs × 4 timeframes from Binance.{'\n'}
        This takes ~90 seconds on first start.
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  container:      { flex: 1, backgroundColor: COLORS.bg, alignItems: 'center',
                    justifyContent: 'center', padding: 32 },
  logo:           { fontSize: 64, marginBottom: 16 },
  title:          { ...FONTS.bold, fontSize: 24, color: COLORS.text, marginBottom: 4 },
  subtitle:       { ...FONTS.regular, fontSize: 15, color: COLORS.textMuted, marginBottom: 32 },
  progressBg:     { width: '100%', height: 6, backgroundColor: COLORS.border,
                    borderRadius: 3, overflow: 'hidden', marginBottom: 8 },
  progressFill:   { height: '100%', backgroundColor: COLORS.accent, borderRadius: 3 },
  progressLabel:  { ...FONTS.medium, fontSize: 13, color: COLORS.accent, marginBottom: 24 },
  hint:           { ...FONTS.regular, fontSize: 13, color: COLORS.textMuted,
                    textAlign: 'center', lineHeight: 22 },
});
