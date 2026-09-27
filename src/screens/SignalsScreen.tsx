/**
 * SignalsScreen — Live signals from Python engine
 */
import React, { useEffect, useState, useCallback } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, RefreshControl,
  StyleSheet, ScrollView, Animated,
} from 'react-native';
import { onEngineStatus, onSignals, getEngineState, getSignals } from '../engine/engineManager';
import type { Signal } from '../engine/pythonEngine';
import { COLORS, FONTS } from '../shared/theme';

function fmtPrice(n: number): string {
  if (n >= 10000) return n.toLocaleString('en-US', { maximumFractionDigits: 0 });
  if (n >= 1000)  return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (n >= 1)     return n.toFixed(4);
  return n.toFixed(6);
}

function fmtAge(ts: number): string {
  const diff = Date.now() - ts;
  if (diff < 60000)    return 'just now';
  if (diff < 3600000)  return `${Math.floor(diff/60000)}m ago`;
  return `${Math.floor(diff/3600000)}h ago`;
}

function tierColor(tier: string): string {
  if (tier === 'GOLDEN') return COLORS.golden;
  if (tier === 'SILVER') return COLORS.silver;
  return COLORS.accent;
}

// ── Signal card ───────────────────────────────────────────────────────────────
function SignalCard({ sig }: { sig: Signal }) {
  const isLong = sig.type === 'LONG';
  const tc     = tierColor(sig.tier);
  const dc     = isLong ? COLORS.profit : COLORS.loss;

  return (
    <View style={[styles.card, { borderLeftColor: dc, borderLeftWidth: 3 }]}>
      {/* Header */}
      <View style={styles.cardHeader}>
        <View style={styles.row}>
          <Text style={[styles.pair, { color: COLORS.text }]}>
            {sig.pair.replace('USDT', '/USDT')}
          </Text>
          <Text style={[styles.tf, { color: COLORS.textMuted }]}> · {sig.timeframe}</Text>
          <View style={[styles.tierBadge, { borderColor: tc + '66', backgroundColor: tc + '22' }]}>
            <Text style={[styles.tierText, { color: tc }]}>{sig.tier}</Text>
          </View>
        </View>
        <View style={[styles.dirBadge, { backgroundColor: dc + '22', borderColor: dc + '66' }]}>
          <Text style={[styles.dirText, { color: dc }]}>{isLong ? '▲ LONG' : '▼ SHORT'}</Text>
        </View>
      </View>

      {/* Confidence bar */}
      <View style={styles.confRow}>
        <View style={styles.confBarBg}>
          <View style={[styles.confBarFill, { width: `${sig.confidence}%` as any, backgroundColor: dc }]} />
        </View>
        <Text style={[styles.confText, { color: dc }]}>{sig.confidence}%</Text>
      </View>

      {/* Price levels */}
      <View style={styles.levelsRow}>
        {[
          { label: 'Entry',  value: fmtPrice(sig.entry),     color: COLORS.text },
          { label: 'SL',     value: fmtPrice(sig.stopLoss),  color: COLORS.loss },
          { label: 'TP',     value: fmtPrice(sig.takeProfit),color: COLORS.profit },
          { label: 'RR',     value: `${sig.riskReward.toFixed(1)}x`, color: COLORS.accent },
        ].map(({ label, value, color }) => (
          <View key={label} style={styles.levelBox}>
            <Text style={styles.levelLabel}>{label}</Text>
            <Text style={[styles.levelValue, { color }]}>${value}</Text>
          </View>
        ))}
      </View>

      {/* Trail info */}
      {sig.trailActivate ? (
        <View style={styles.trailRow}>
          <Text style={styles.trailText}>
            🎯 Trail at ${fmtPrice(sig.trailActivate)}
          </Text>
        </View>
      ) : null}

      {/* Patterns */}
      {(sig.indicators?.patterns ?? []).length > 0 && (
        <View style={styles.patternsRow}>
          {sig.indicators.patterns!.slice(0, 3).map((p, i) => (
            <View key={i} style={styles.patBadge}>
              <Text style={styles.patText}>{p}</Text>
            </View>
          ))}
        </View>
      )}

      {/* Footer */}
      <View style={styles.cardFooter}>
        <Text style={styles.ageText}>{fmtAge(sig.timestamp)}</Text>
        {sig.indicators?.fvg ? (
          <Text style={styles.fvgText}>{sig.indicators.fvg}</Text>
        ) : null}
      </View>
    </View>
  );
}

// ── Main screen ───────────────────────────────────────────────────────────────
export default function SignalsScreen() {
  const [signals,   setSignals]   = useState<Signal[]>(getSignals());
  const [state,     setState]     = useState(getEngineState());
  const [refreshing,setRefreshing]= useState(false);

  useEffect(() => {
    const u1 = onSignals(setSignals);
    const u2 = onEngineStatus(setState);
    return () => { u1(); u2(); };
  }, []);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    setTimeout(() => setRefreshing(false), 1500);
  }, []);

  const dotColor = state.online && !state.bootstrapping ? COLORS.profit
                 : state.bootstrapping ? COLORS.warning : COLORS.loss;
  const statusText = !state.online        ? '⚠️ Engine offline — start Termux engine'
                   : state.bootstrapping  ? '⏳ Engine warming up…'
                   : `✅ ${state.pairs} pairs · ${state.trend === 'bullish' ? '📈 BULLISH' : '📉 BEARISH'}`;

  return (
    <View style={styles.container}>
      {/* Engine status bar */}
      <View style={[styles.statusBar, { backgroundColor: state.online ? COLORS.surface : '#2d0a0a' }]}>
        <View style={[styles.dot, { backgroundColor: dotColor }]} />
        <Text style={[styles.statusText, { color: state.online ? COLORS.textMuted : COLORS.loss }]}>
          {statusText}
        </Text>
      </View>

      {/* Trend banner */}
      {state.online && !state.bootstrapping && (
        <View style={[styles.trendBanner, {
          backgroundColor: state.trend === 'bullish' ? '#0d2818' : '#2d0a0a',
          borderColor:     state.trend === 'bullish' ? COLORS.profit : COLORS.loss,
        }]}>
          <Text style={[styles.trendText, {
            color: state.trend === 'bullish' ? COLORS.profit : COLORS.loss,
          }]}>
            {state.trend === 'bullish' ? '📈 BULLISH — LONG signals active' : '📉 BEARISH — waiting for reversal'}
          </Text>
          {state.btcReason ? (
            <Text style={styles.trendSub}>{state.btcReason}</Text>
          ) : null}
        </View>
      )}

      {/* Signal list */}
      {signals.length === 0 ? (
        <ScrollView
          contentContainerStyle={styles.emptyContainer}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} />}
        >
          <Text style={styles.emptyIcon}>📡</Text>
          <Text style={styles.emptyTitle}>
            {!state.online ? 'Engine Offline' : state.bootstrapping ? 'Warming Up…' : 'No Signals Yet'}
          </Text>
          <Text style={styles.emptyBody}>
            {!state.online
              ? 'Open Termux and run:\nbash ~/crypto-engine/start.sh'
              : state.bootstrapping
              ? 'Loading pairs from Binance…\nWait ~60 seconds'
              : 'Scanning 196 pairs across 4 timeframes.\nYou\'ll be notified when a signal fires.'}
          </Text>
        </ScrollView>
      ) : (
        <FlatList
          data={signals}
          keyExtractor={s => s.id}
          renderItem={({ item }) => <SignalCard sig={item} />}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} />}
          contentContainerStyle={{ padding: 12, paddingBottom: 80 }}
          showsVerticalScrollIndicator={false}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container:     { flex: 1, backgroundColor: COLORS.bg },
  statusBar:     { flexDirection: 'row', alignItems: 'center', padding: 10, paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  dot:           { width: 8, height: 8, borderRadius: 4, marginRight: 8 },
  statusText:    { ...FONTS.medium, fontSize: 12 },
  trendBanner:   { padding: 10, paddingHorizontal: 14, borderBottomWidth: 1.5 },
  trendText:     { ...FONTS.bold, fontSize: 14 },
  trendSub:      { ...FONTS.regular, fontSize: 10, color: COLORS.textMuted, marginTop: 2 },
  emptyContainer:{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40 },
  emptyIcon:     { fontSize: 52, marginBottom: 16 },
  emptyTitle:    { ...FONTS.bold, fontSize: 18, color: COLORS.text, marginBottom: 10, textAlign: 'center' },
  emptyBody:     { ...FONTS.regular, fontSize: 13, color: COLORS.textMuted, textAlign: 'center', lineHeight: 20 },
  card:          { backgroundColor: COLORS.surface, borderRadius: 12, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: COLORS.border },
  cardHeader:    { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  row:           { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pair:          { ...FONTS.bold, fontSize: 16 },
  tf:            { ...FONTS.regular, fontSize: 12 },
  tierBadge:     { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 4, borderWidth: 1 },
  tierText:      { ...FONTS.bold, fontSize: 10 },
  dirBadge:      { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 5, borderWidth: 1 },
  dirText:       { ...FONTS.bold, fontSize: 11 },
  confRow:       { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  confBarBg:     { flex: 1, height: 5, backgroundColor: '#21262d', borderRadius: 3, overflow: 'hidden' },
  confBarFill:   { height: 5, borderRadius: 3 },
  confText:      { ...FONTS.bold, fontSize: 12, width: 36, textAlign: 'right' },
  levelsRow:     { flexDirection: 'row', gap: 6, marginBottom: 8 },
  levelBox:      { flex: 1, backgroundColor: '#0d1117', borderRadius: 6, padding: 6, alignItems: 'center' },
  levelLabel:    { ...FONTS.regular, fontSize: 9, color: COLORS.textMuted, marginBottom: 2 },
  levelValue:    { ...FONTS.bold, fontSize: 11 },
  trailRow:      { backgroundColor: '#0d1f1a', borderRadius: 6, padding: 6, marginBottom: 6, borderWidth: 1, borderColor: '#26a69a44' },
  trailText:     { ...FONTS.medium, fontSize: 11, color: '#26a69a' },
  patternsRow:   { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginBottom: 6 },
  patBadge:      { backgroundColor: COLORS.accent + '18', borderWidth: 1, borderColor: COLORS.accent + '33', borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 },
  patText:       { ...FONTS.regular, fontSize: 10, color: '#79c0ff' },
  cardFooter:    { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  ageText:       { ...FONTS.regular, fontSize: 10, color: COLORS.textMuted },
  fvgText:       { ...FONTS.regular, fontSize: 10, color: '#d2a8ff', maxWidth: 200 },
});
