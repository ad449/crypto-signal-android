import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import type { EngineStatus } from '../shared/types';
import { COLORS, SPACING } from '../shared/theme';

export default function EngineStatusBar({ status }: { status: EngineStatus }) {
  const color = status.connected && status.bootstrapped ? COLORS.profit
              : status.connected ? COLORS.warning : COLORS.loss;
  const label = status.connected && status.bootstrapped ? 'Live'
              : status.connected ? 'Warming up…' : 'Offline';

  return (
    <View style={[styles.bar, { backgroundColor: color + '14', borderBottomColor: color + '30' }]}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={[styles.label, { color }]}>{label}</Text>
      {status.bootstrapped && (
        <>
          <Text style={styles.sep}>·</Text>
          <Text style={styles.info}>{status.pairs} pairs</Text>
          <Text style={styles.sep}>·</Text>
          <Text style={styles.info}>BTC ${status.btcPrice > 0 ? status.btcPrice.toLocaleString('en-US',{maximumFractionDigits:0}) : '—'}</Text>
          <Text style={styles.sep}>·</Text>
          <Text style={[styles.modeText, { color: status.mode === 'LONG' ? COLORS.profit : COLORS.loss }]}>
            {status.mode} mode
          </Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar:   { flexDirection: 'row', alignItems: 'center', paddingHorizontal: SPACING.md, paddingVertical: 6, gap: 5, borderBottomWidth: 1 },
  dot:   { width: 7, height: 7, borderRadius: 4 },
  label: { fontSize: 11, fontWeight: '700' },
  sep:   { fontSize: 10, color: COLORS.textDim },
  info:  { fontSize: 11, color: COLORS.textMuted },
  modeText: { fontSize: 11, fontWeight: '700' },
});
