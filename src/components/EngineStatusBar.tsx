import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import type { EngineStatus } from '../shared/types';
import { COLORS, SPACING } from '../shared/theme';

export default function EngineStatusBar({ status }: { status: EngineStatus }) {
  // Don't show "Offline" immediately on startup — engine needs time to initialize
  // Only show Offline after 15 seconds if still not connected
  const [startupGrace, setStartupGrace] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => setStartupGrace(false), 15_000);
    return () => clearTimeout(t);
  }, []);

  const isLive      = status.connected && status.bootstrapped;
  const isLoading   = startupGrace || (!status.bootstrapped);
  const isOffline   = !startupGrace && !status.connected && !status.bootstrapped;

  const color = isLive ? COLORS.profit : isOffline ? COLORS.loss : COLORS.warning;
  const label = isLive
    ? 'Live'
    : isOffline
    ? 'Offline'
    : status.bootstrapped
    ? 'Connecting…'
    : 'Loading market data…';

  return (
    <View style={[styles.bar, { backgroundColor: color + '14', borderBottomColor: color + '30' }]}>
      {isLoading && !isOffline
        ? <ActivityIndicator size="small" color={color} style={{ marginRight: 4 }} />
        : <View style={[styles.dot, { backgroundColor: color }]} />
      }
      <Text style={[styles.label, { color }]}>{label}</Text>
      {isLive && (
        <>
          <Text style={styles.sep}>·</Text>
          <Text style={styles.info}>{status.pairs} pairs</Text>
          <Text style={styles.sep}>·</Text>
          <Text style={styles.info}>BTC ${status.btcPrice > 0 ? status.btcPrice.toLocaleString('en-US', { maximumFractionDigits: 0 }) : '—'}</Text>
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
  bar:      { flexDirection: 'row', alignItems: 'center', paddingHorizontal: SPACING.md, paddingVertical: 6, gap: 5, borderBottomWidth: 1 },
  dot:      { width: 7, height: 7, borderRadius: 4 },
  label:    { fontSize: 11, fontWeight: '700' },
  sep:      { fontSize: 10, color: COLORS.textDim },
  info:     { fontSize: 11, color: COLORS.textMuted },
  modeText: { fontSize: 11, fontWeight: '700' },
});
