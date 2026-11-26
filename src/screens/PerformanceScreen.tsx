import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, RefreshControl } from 'react-native';
import { getPerformanceStats } from '../db/database';
import SignalCard from '../components/SignalCard';
import type { PerformanceStats, Signal } from '../shared/types';
import { COLORS, SPACING, RADIUS } from '../shared/theme';

function StatCard({ label, value, sub, color = COLORS.text }: { label: string; value: string; sub?: string; color?: string }) {
  return (
    <View style={styles.statCard}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={[styles.statValue, { color }]}>{value}</Text>
      {sub && <Text style={styles.statSub}>{sub}</Text>}
    </View>
  );
}

export default function PerformanceScreen() {
  const [stats,     setStats]     = useState<PerformanceStats | null>(null);
  const [outcomes,  setOutcomes]  = useState<Signal[]>([]);
  const [section,   setSection]   = useState<'overview'|'history'>('overview');
  const [loading,   setLoading]   = useState(true);
  const [refreshing,setRefreshing]= useState(false);

  const load = useCallback(async () => {
    const data = await getPerformanceStats();
    setStats(data as unknown as PerformanceStats);
    const { getRecentSignals } = await import('../db/database');
    const sigs = await getRecentSignals(100);
    setOutcomes(sigs);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const noData = !stats || (stats as any).total === 0;

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 100 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} />}>

      {/* Section tabs */}
      <View style={styles.tabs}>
        {(['overview','history'] as const).map(s => (
          <TouchableOpacity key={s} style={[styles.tab, section === s && styles.tabActive]} onPress={() => setSection(s)}>
            <Text style={[styles.tabText, section === s && styles.tabTextActive]}>
              {s === 'overview' ? '📈 Overview' : '📋 History'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {noData ? (
        <View style={styles.noData}>
          <Text style={styles.noDataIcon}>📊</Text>
          <Text style={styles.noDataTitle}>No Performance Data Yet</Text>
          <Text style={styles.noDataBody}>Signals are tracked automatically as they fire. Win/Loss outcomes are updated every 5 minutes.</Text>
        </View>
      ) : section === 'overview' ? (
        <View style={styles.overview}>
          {/* Hero stats */}
          <View style={styles.heroRow}>
            <View style={styles.heroCard}>
              <Text style={styles.heroLabel}>WIN RATE</Text>
              <Text style={[styles.heroValue, { color: (stats as any).winRate >= 60 ? COLORS.profit : COLORS.warning }]}>
                {(stats as any).winRate}%
              </Text>
              <Text style={styles.heroSub}>{(stats as any).wins}W / {(stats as any).losses}L</Text>
            </View>
            <View style={styles.heroCard}>
              <Text style={styles.heroLabel}>TOTAL R</Text>
              <Text style={[styles.heroValue, { color: (stats as any).totalR >= 0 ? COLORS.profit : COLORS.loss }]}>
                {(stats as any).totalR >= 0 ? '+' : ''}{(stats as any).totalR}R
              </Text>
              <Text style={styles.heroSub}>net profit</Text>
            </View>
          </View>

          {/* Stats grid */}
          <View style={styles.statsGrid}>
            <StatCard label="Total"          value={String((stats as any).total)}         />
            <StatCard label="Pending"         value={String((stats as any).pending)}       color={COLORS.info} />
            <StatCard label="Profit Factor"   value={String((stats as any).profitFactor)}  color={(stats as any).profitFactor >= 1.5 ? COLORS.profit : COLORS.warning} />
            <StatCard label="Avg Win"         value={`+${(stats as any).avgRRWin}R`}       color={COLORS.profit} />
            <StatCard label="Avg Loss"        value={`-${(stats as any).avgRRLoss}R`}      color={COLORS.loss} />
            <StatCard label="Expired"         value={String((stats as any).expired)}       color={COLORS.textMuted} />
          </View>

          {/* Equity curve (simple text representation) */}
          {(stats as any).equityCurve?.length > 1 && (
            <View style={styles.curveCard}>
              <Text style={styles.curveTitle}>📈 Equity Curve</Text>
              {(stats as any).equityCurve.slice(-10).map((pt: any, i: number) => (
                <View key={i} style={styles.curveRow}>
                  <Text style={styles.curveDate}>{pt.date}</Text>
                  <View style={[styles.curveBar, { width: Math.max(4, Math.abs(pt.cumR) * 10) as any, backgroundColor: pt.cumR >= 0 ? COLORS.profit : COLORS.loss }]} />
                  <Text style={[styles.curveR, { color: pt.cumR >= 0 ? COLORS.profit : COLORS.loss }]}>
                    {pt.cumR >= 0 ? '+' : ''}{pt.cumR}R
                  </Text>
                </View>
              ))}
            </View>
          )}
        </View>
      ) : (
        <View>
          {outcomes.map(sig => <SignalCard key={sig.id} signal={sig} onPress={() => {}} />)}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container:    { flex: 1, backgroundColor: COLORS.bg },
  tabs:         { flexDirection: 'row', padding: SPACING.sm, gap: SPACING.xs, borderBottomWidth: 1, borderColor: COLORS.border },
  tab:          { paddingHorizontal: 14, paddingVertical: 7, borderRadius: RADIUS.md, backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  tabActive:    { backgroundColor: COLORS.accent + '20', borderColor: COLORS.accent },
  tabText:      { fontSize: 13, color: COLORS.textMuted, fontWeight: '600' },
  tabTextActive:{ color: COLORS.accent },
  noData:       { alignItems: 'center', padding: 50 },
  noDataIcon:   { fontSize: 56, marginBottom: 16 },
  noDataTitle:  { fontSize: 20, fontWeight: '800', color: COLORS.text, marginBottom: 10 },
  noDataBody:   { fontSize: 13, color: COLORS.textMuted, textAlign: 'center', lineHeight: 20 },
  overview:     { padding: SPACING.md },
  heroRow:      { flexDirection: 'row', gap: SPACING.md, marginBottom: SPACING.md },
  heroCard:     { flex: 1, backgroundColor: COLORS.surface, borderRadius: RADIUS.lg, padding: SPACING.lg, alignItems: 'center', borderWidth: 1, borderColor: COLORS.border },
  heroLabel:    { fontSize: 10, color: COLORS.textMuted, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 6 },
  heroValue:    { fontSize: 38, fontWeight: '900', lineHeight: 42 },
  heroSub:      { fontSize: 11, color: COLORS.textMuted, marginTop: 4 },
  statsGrid:    { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs, marginBottom: SPACING.md },
  statCard:     { backgroundColor: COLORS.surface, borderRadius: RADIUS.md, padding: SPACING.md, flex: 1, minWidth: '30%', borderWidth: 1, borderColor: COLORS.border },
  statLabel:    { fontSize: 9, color: COLORS.textDim, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 },
  statValue:    { fontSize: 20, fontWeight: '800' },
  statSub:      { fontSize: 10, color: COLORS.textMuted },
  curveCard:    { backgroundColor: COLORS.surface, borderRadius: RADIUS.lg, padding: SPACING.md, borderWidth: 1, borderColor: COLORS.border },
  curveTitle:   { fontSize: 13, fontWeight: '700', color: COLORS.textMuted, marginBottom: SPACING.sm },
  curveRow:     { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, marginBottom: 4 },
  curveDate:    { fontSize: 10, color: COLORS.textDim, width: 70 },
  curveBar:     { height: 8, borderRadius: 4, minWidth: 4 },
  curveR:       { fontSize: 11, fontWeight: '700', marginLeft: 4 },
});
