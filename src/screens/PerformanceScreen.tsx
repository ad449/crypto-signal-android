/**
 * PerformanceScreen.tsx — Win/loss stats + recent outcomes
 */

import React, { useEffect, useState, useCallback } from 'react';
import {
  View, Text, ScrollView, StyleSheet, RefreshControl,
  TouchableOpacity, ActivityIndicator,
} from 'react-native';
import { getPerformanceStats } from '../engine/db';
import type { SignalOutcome } from '../shared/types';
import { COLORS, FONTS } from '../shared/theme';

interface Stats {
  total: number; wins: number; losses: number;
  winRate: number; avgRrWin: number; profitFactor: number;
  expectancy: number; totalR: number;
  recentOutcomes: SignalOutcome[];
}

export default function PerformanceScreen() {
  const [stats,      setStats]      = useState<Stats | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const s = await getPerformanceStats();
    setStats(s);
  }, []);

  useEffect(() => { load(); }, [load]);

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  if (!stats) return (
    <View style={s.center}>
      <ActivityIndicator size="large" color={COLORS.accent} />
    </View>
  );

  const wr = stats.winRate.toFixed(1);
  const wrColor = stats.winRate >= 65 ? COLORS.profit :
                  stats.winRate >= 50 ? COLORS.warning : COLORS.loss;

  return (
    <ScrollView
      style={s.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} colors={[COLORS.accent]} />}
      showsVerticalScrollIndicator={false}
    >
      {/* Header */}
      <View style={s.header}>
        <Text style={s.headerTitle}>Performance</Text>
        <Text style={s.headerSub}>Based on {stats.total} resolved trades</Text>
      </View>

      {/* Main stats grid */}
      <View style={s.grid}>
        <StatBox label="Win Rate"       value={`${wr}%`}                color={wrColor} big />
        <StatBox label="Total R"        value={`${stats.totalR >= 0 ? '+' : ''}${stats.totalR.toFixed(2)}R`}
                                                                         color={stats.totalR >= 0 ? COLORS.profit : COLORS.loss} big />
        <StatBox label="Trades"         value={String(stats.total)} />
        <StatBox label="Wins"           value={String(stats.wins)}       color={COLORS.profit} />
        <StatBox label="Losses"         value={String(stats.losses)}     color={COLORS.loss} />
        <StatBox label="Profit Factor"  value={`${stats.profitFactor.toFixed(2)}x`}
                                                                         color={stats.profitFactor >= 1.5 ? COLORS.profit : stats.profitFactor >= 1 ? COLORS.warning : COLORS.loss} />
        <StatBox label="Avg Win"        value={`+${stats.avgRrWin.toFixed(2)}R`} color={COLORS.profit} />
        <StatBox label="Expectancy"     value={`${stats.expectancy >= 0 ? '+' : ''}${stats.expectancy.toFixed(3)}R`}
                                                                         color={stats.expectancy >= 0 ? COLORS.profit : COLORS.loss} />
      </View>

      {/* Verdict */}
      <View style={[s.verdict, { borderColor: wrColor }]}>
        <Text style={[s.verdictText, { color: wrColor }]}>
          {stats.total === 0    ? '📊 No trades yet — waiting for signals'
          : stats.winRate >= 75 ? '🏆 Highly Profitable — Strong edge!'
          : stats.winRate >= 60 ? '📈 Profitable — Solid performance'
          : stats.winRate >= 50 ? '⚠️ Marginal — Needs more data'
          :                       '📉 Unprofitable — Review strategy'}
        </Text>
      </View>

      {/* Recent outcomes */}
      {stats.recentOutcomes.length > 0 && (
        <View style={s.section}>
          <Text style={s.sectionTitle}>Recent Trades</Text>
          {stats.recentOutcomes.map((o, idx) => (
            <OutcomeRow key={o.signal.id + idx} outcome={o} />
          ))}
        </View>
      )}

      {stats.total === 0 && (
        <View style={s.center}>
          <Text style={s.emptyIcon}>📊</Text>
          <Text style={s.emptyTitle}>No resolved trades yet</Text>
          <Text style={s.emptyBody}>
            Performance data builds up as signals hit their TP or SL.{'\n'}
            Pull to refresh.
          </Text>
        </View>
      )}

      <View style={{ height: 32 }} />
    </ScrollView>
  );
}

// ─── Stat box ─────────────────────────────────────────────────────────────────
function StatBox({ label, value, color, big }: { label: string; value: string; color?: string; big?: boolean }) {
  return (
    <View style={[s.statBox, big && s.statBoxBig]}>
      <Text style={[s.statValue, big && s.statValueBig, color ? { color } : {}]}>{value}</Text>
      <Text style={s.statLabel}>{label}</Text>
    </View>
  );
}

// ─── Outcome row ─────────────────────────────────────────────────────────────
function OutcomeRow({ outcome }: { outcome: SignalOutcome }) {
  const { signal: sig, status, rrAchieved } = outcome;
  const isWin  = status === 'WIN';
  const color  = isWin ? COLORS.profit : COLORS.loss;
  const icon   = isWin ? '✅' : '🔴';
  const tierIc = sig.tier === 'GOLDEN' ? '🏆' : sig.tier === 'SILVER' ? '🥈' : '⚡';

  return (
    <View style={s.outcomeRow}>
      <Text style={s.outcomeIcon}>{icon}</Text>
      <View style={s.outcomeInfo}>
        <Text style={s.outcomePair}>{tierIc} {sig.pair.replace('USDT', '/USDT')} <Text style={s.outcomeTf}>{sig.timeframe}</Text></Text>
        <Text style={s.outcomeConf}>{sig.confidence}% · {sig.type}</Text>
      </View>
      <View style={s.outcomeRight}>
        <Text style={[s.outcomeRR, { color }]}>
          {isWin ? '+' : '-'}{Math.abs(rrAchieved ?? 0).toFixed(2)}R
        </Text>
        <Text style={[s.outcomeStatus, { color }]}>{status}</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  container:      { flex: 1, backgroundColor: COLORS.bg },
  header:         { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 12,
                    borderBottomWidth: 1, borderBottomColor: COLORS.border },
  headerTitle:    { ...FONTS.bold, fontSize: 22, color: COLORS.text },
  headerSub:      { ...FONTS.regular, fontSize: 13, color: COLORS.textMuted, marginTop: 4 },
  grid:           { flexDirection: 'row', flexWrap: 'wrap', padding: 12, gap: 8 },
  statBox:        { width: '31%', backgroundColor: COLORS.surface, borderRadius: 12,
                    padding: 14, alignItems: 'center', borderWidth: 1, borderColor: COLORS.border },
  statBoxBig:     { width: '48%' },
  statValue:      { ...FONTS.bold, fontSize: 20, color: COLORS.text },
  statValueBig:   { fontSize: 28 },
  statLabel:      { ...FONTS.regular, fontSize: 11, color: COLORS.textMuted, marginTop: 4, textAlign: 'center' },
  verdict:        { marginHorizontal: 12, borderRadius: 10, borderWidth: 1,
                    padding: 14, marginBottom: 16 },
  verdictText:    { ...FONTS.bold, fontSize: 14, textAlign: 'center' },
  section:        { paddingHorizontal: 12 },
  sectionTitle:   { ...FONTS.bold, fontSize: 16, color: COLORS.text, marginBottom: 10 },
  outcomeRow:     { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.surface,
                    borderRadius: 10, padding: 12, marginBottom: 8,
                    borderWidth: 1, borderColor: COLORS.border },
  outcomeIcon:    { fontSize: 22, marginRight: 10 },
  outcomeInfo:    { flex: 1 },
  outcomePair:    { ...FONTS.bold, fontSize: 14, color: COLORS.text },
  outcomeTf:      { ...FONTS.regular, fontSize: 12, color: COLORS.textMuted },
  outcomeConf:    { ...FONTS.regular, fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  outcomeRight:   { alignItems: 'flex-end' },
  outcomeRR:      { ...FONTS.bold, fontSize: 16 },
  outcomeStatus:  { ...FONTS.medium, fontSize: 11, marginTop: 2 },
  center:         { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  emptyIcon:      { fontSize: 48, marginBottom: 16 },
  emptyTitle:     { ...FONTS.bold, fontSize: 18, color: COLORS.text, marginBottom: 8, textAlign: 'center' },
  emptyBody:      { ...FONTS.regular, fontSize: 14, color: COLORS.textMuted, textAlign: 'center', lineHeight: 22 },
});
