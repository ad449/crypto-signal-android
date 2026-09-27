/**
 * EngineStatusBar.tsx — Compact status banner shown at top of screens
 */

import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import type { EngineStatus } from '../engine/websocket';
import { COLORS, FONTS } from '../shared/theme';

interface Props {
  status: EngineStatus;
  onReconnect?: () => void;
}

export default function EngineStatusBar({ status, onReconnect }: Props) {
  const isOnline = status.connected && status.bootstrapped;
  const isBooting= status.connected && !status.bootstrapped;

  const bg    = isOnline ? '#0d2818' : isBooting ? '#1c1a0d' : '#1c0d0d';
  const border= isOnline ? COLORS.profit : isBooting ? COLORS.warning : COLORS.loss;
  const dot   = isOnline ? COLORS.profit : isBooting ? COLORS.warning : COLORS.loss;

  const label = isOnline  ? `🟢 Engine live — ${status.pairs} pairs · ${status.streams} streams`
              : isBooting ? `⏳ Warming up — loading candle data…`
              :             `🔴 Engine offline — tap to retry`;

  return (
    <TouchableOpacity
      style={[s.bar, { backgroundColor: bg, borderColor: border }]}
      onPress={!isOnline ? onReconnect : undefined}
      activeOpacity={isOnline ? 1 : 0.7}
    >
      <View style={[s.dot, { backgroundColor: dot,
        shadowColor: dot, shadowRadius: isOnline ? 6 : 0, shadowOpacity: 0.8 }]} />
      <Text style={[s.label, { color: isOnline ? COLORS.profit : isBooting ? COLORS.warning : COLORS.loss }]}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const s = StyleSheet.create({
  bar:   { flexDirection: 'row', alignItems: 'center', gap: 8,
           marginHorizontal: 12, marginVertical: 6,
           borderRadius: 10, borderWidth: 1,
           paddingHorizontal: 12, paddingVertical: 8 },
  dot:   { width: 8, height: 8, borderRadius: 4 },
  label: { ...FONTS.medium, fontSize: 12, flex: 1 },
});
