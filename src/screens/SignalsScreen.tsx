import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, FlatList, StyleSheet, RefreshControl, TouchableOpacity } from 'react-native';
import SignalCard from '../components/SignalCard';
import NearSignalCard from '../components/NearSignalCard';
import EngineStatusBar from '../components/EngineStatusBar';
import { onSignals, onEngineStatus, getNearSignals, loadSignalsFromDB } from '../engine/engineManager';
import type { Signal, EngineStatus, NearSignalPair } from '../shared/types';
import { COLORS, SPACING, RADIUS } from '../shared/theme';

export default function SignalsScreen() {
  const [signals,   setSignals]   = useState<Signal[]>([]);
  const [status,    setStatus]    = useState<EngineStatus>({ connected:false,bootstrapped:false,pairs:0,streams:0,mode:'SHORT',marketTrend:'bearish',btcPrice:0,lastUpdate:0 });
  const [nearPairs, setNearPairs] = useState<NearSignalPair[]>([]);
  const [filter,    setFilter]    = useState<'ALL'|'LONG'|'SHORT'|'PENDING'>('ALL');
  const [refreshing,setRefreshing]= useState(false);

  useEffect(() => {
    loadSignalsFromDB();
    const unsubSig = onSignals(setSignals);
    const unsubSt  = onEngineStatus(setStatus);
    return () => { unsubSig(); unsubSt(); };
  }, []);

  // Refresh near signals every 2 min
  useEffect(() => {
    const refresh = () => setNearPairs(getNearSignals(5));
    refresh();
    const t = setInterval(refresh, 2 * 60 * 1000);
    return () => clearInterval(t);
  }, [status.bootstrapped]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadSignalsFromDB();
    setNearPairs(getNearSignals(5));
    setRefreshing(false);
  }, []);

  const filtered = signals.filter(s => {
    if (filter === 'LONG')    return s.type === 'LONG';
    if (filter === 'SHORT')   return s.type === 'SHORT';
    if (filter === 'PENDING') return s.status === 'PENDING';
    return true;
  });

  const hasSignals = filtered.length > 0;

  return (
    <View style={styles.container}>
      <EngineStatusBar status={status} />

      {/* Filter tabs */}
      <View style={styles.filterRow}>
        {(['ALL','LONG','SHORT','PENDING'] as const).map(f => (
          <TouchableOpacity key={f} style={[styles.filterBtn, filter === f && styles.filterBtnActive]} onPress={() => setFilter(f)}>
            <Text style={[styles.filterText, filter === f && styles.filterTextActive]}>{f}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <FlatList
        data={hasSignals ? filtered : []}
        keyExtractor={s => s.id}
        renderItem={({ item }) => <SignalCard signal={item} onPress={() => {}} />}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} />}
        contentContainerStyle={{ paddingBottom: 100 }}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyIcon}>📡</Text>
            <Text style={styles.emptyTitle}>
              {!status.bootstrapped ? 'Loading candles…' : 'No signals yet'}
            </Text>
            <Text style={styles.emptyBody}>
              {!status.bootstrapped
                ? 'Fetching market data from Binance. Takes ~30 seconds.'
                : 'Engine scanning 4h + 6h on 65 pairs.\nSignals fire when EMA21/RSI/ADX all align.'}
            </Text>

            {/* Near signals */}
            {status.bootstrapped && nearPairs.length > 0 && (
              <View style={styles.nearWrap}>
                <View style={styles.nearHeader}>
                  <Text style={styles.nearTitle}>👀 Pairs to Watch</Text>
                  <View style={[styles.nearModeBadge, { backgroundColor: status.mode === 'SHORT' ? COLORS.loss + '20' : COLORS.profit + '20' }]}>
                    <Text style={[styles.nearModeText, { color: status.mode === 'SHORT' ? COLORS.loss : COLORS.profit }]}>
                      {status.mode === 'SHORT' ? '▼' : '▲'} {status.mode} mode
                    </Text>
                  </View>
                </View>
                {nearPairs.map((p, i) => <NearSignalCard key={`${p.pair}_${p.timeframe}`} item={p} rank={i} />)}
                <Text style={styles.nearNote}>Not signals — pairs approaching entry zone. Updates every 2 min.</Text>
              </View>
            )}

            {/* Active strategies */}
            {status.bootstrapped && (
              <View style={styles.strategiesBox}>
                <Text style={styles.strategiesTitle}>Active Strategies</Text>
                {[
                  { icon:'🐻', name:'Bear EMA Pullback', desc:'SHORT — EMA21/50 reject + pattern' },
                  { icon:'🐂', name:'Bull EMA Pullback', desc:'LONG — EMA21/50 bounce + RSI zone' },
                  { icon:'🤖', name:'ML Filter',         desc:'0.60 threshold on all signals' },
                ].map(s => (
                  <View key={s.name} style={styles.stratRow}>
                    <Text style={styles.stratIcon}>{s.icon}</Text>
                    <View>
                      <Text style={styles.stratName}>{s.name}</Text>
                      <Text style={styles.stratDesc}>{s.desc}</Text>
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container:    { flex: 1, backgroundColor: COLORS.bg },
  filterRow:    { flexDirection: 'row', padding: SPACING.sm, gap: SPACING.xs, borderBottomWidth: 1, borderColor: COLORS.border },
  filterBtn:    { paddingHorizontal: 12, paddingVertical: 5, borderRadius: RADIUS.full, borderWidth: 1, borderColor: COLORS.border },
  filterBtnActive: { backgroundColor: COLORS.accent + '20', borderColor: COLORS.accent },
  filterText:   { fontSize: 12, color: COLORS.textMuted, fontWeight: '600' },
  filterTextActive: { color: COLORS.accent },
  empty:        { alignItems: 'center', paddingTop: 40, paddingHorizontal: SPACING.lg },
  emptyIcon:    { fontSize: 48, marginBottom: 12 },
  emptyTitle:   { fontSize: 18, fontWeight: '800', color: COLORS.text, marginBottom: 8 },
  emptyBody:    { fontSize: 13, color: COLORS.textMuted, textAlign: 'center', lineHeight: 20, marginBottom: 24 },
  nearWrap:     { width: '100%', marginBottom: 20 },
  nearHeader:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: SPACING.sm },
  nearTitle:    { fontSize: 13, fontWeight: '700', color: COLORS.textMuted },
  nearModeBadge:{ borderRadius: RADIUS.full, paddingHorizontal: 8, paddingVertical: 3 },
  nearModeText: { fontSize: 10, fontWeight: '700' },
  nearNote:     { fontSize: 10, color: COLORS.textDim, textAlign: 'center', marginTop: 6 },
  strategiesBox:{ width: '100%', backgroundColor: COLORS.surface, borderRadius: RADIUS.md, padding: SPACING.md, borderWidth: 1, borderColor: COLORS.border },
  strategiesTitle:{ fontSize: 11, color: COLORS.textMuted, textTransform: 'uppercase', letterSpacing: 0.6, fontWeight: '600', marginBottom: SPACING.sm },
  stratRow:     { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingVertical: SPACING.xs, borderBottomWidth: 1, borderBottomColor: COLORS.borderSubtle },
  stratIcon:    { fontSize: 16 },
  stratName:    { fontSize: 12, fontWeight: '600', color: COLORS.text },
  stratDesc:    { fontSize: 10, color: COLORS.textMuted },
});
