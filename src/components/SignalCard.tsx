import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Animated } from 'react-native';
import type { Signal } from '../shared/types';
import { COLORS, FONTS, RADIUS, SPACING } from '../shared/theme';

interface Props {
  signal: Signal;
  onPress: (s: Signal) => void;
}

function fmt(n: number): string {
  if (n >= 10000) return n.toLocaleString('en-US', { maximumFractionDigits: 0 });
  if (n >= 1000)  return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (n >= 1)     return n.toFixed(4);
  return n.toFixed(6);
}

function ageStr(ts: number): string {
  const d = Date.now() - ts;
  if (d < 60000)      return 'Just now';
  if (d < 3600000)    return `${Math.floor(d / 60000)}m ago`;
  if (d < 86400000)   return `${Math.floor(d / 3600000)}h ago`;
  return `${Math.floor(d / 86400000)}d ago`;
}

export default function SignalCard({ signal: sig, onPress }: Props) {
  const isLong    = sig.type === 'LONG';
  const sideColor = isLong ? COLORS.profit : COLORS.loss;
  const tierIcon  = sig.tier === 'GOLDEN' ? '🏆' : sig.tier === 'SILVER' ? '🥈' : '⚡';

  // Live price tracking for PENDING signals
  const [livePrice, setLivePrice] = useState<number | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (sig.status !== 'PENDING') return;
    const fetchPrice = async () => {
      try {
        const r = await fetch(`https://api.binance.com/api/v3/ticker/price?symbol=${sig.pair}`);
        const d = await r.json();
        setLivePrice(parseFloat(d.price));
      } catch {}
    };
    fetchPrice();
    intervalRef.current = setInterval(fetchPrice, 15000);
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [sig.pair, sig.status]);

  const slDist = Math.abs(sig.entry - sig.stopLoss);
  const curR = livePrice && slDist > 0
    ? (isLong ? (livePrice - sig.entry) / slDist : (sig.entry - livePrice) / slDist)
    : null;
  const pctToTP = livePrice
    ? Math.min(100, Math.max(-50,
        isLong
          ? (livePrice - sig.entry) / Math.abs(sig.takeProfit - sig.entry) * 100
          : (sig.entry - livePrice) / Math.abs(sig.entry - sig.takeProfit) * 100,
      ))
    : null;

  const statusColor = sig.status === 'WIN' ? COLORS.profit : sig.status === 'LOSS' ? COLORS.loss : sig.status === 'EXPIRED' ? COLORS.textMuted : COLORS.info;

  return (
    <TouchableOpacity style={[styles.card, { borderLeftColor: sideColor }]} onPress={() => onPress(sig)} activeOpacity={0.75}>

      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={[styles.pair, { color: COLORS.text }]}>{sig.pair.replace('USDT','')}<Text style={styles.usdt}>/USDT</Text></Text>
          <View style={[styles.tfBadge]}>
            <Text style={styles.tfText}>{sig.timeframe.toUpperCase()}</Text>
          </View>
          <Text style={styles.tierIcon}>{tierIcon}</Text>
        </View>
        <View style={[styles.dirBadge, { backgroundColor: sideColor + '20', borderColor: sideColor + '60' }]}>
          <Text style={[styles.dirText, { color: sideColor }]}>{isLong ? '▲ LONG' : '▼ SHORT'}</Text>
        </View>
      </View>

      {/* Price grid */}
      <View style={styles.priceGrid}>
        {[
          { label: 'Entry',  value: fmt(sig.entry),      color: COLORS.text },
          { label: 'Stop',   value: fmt(sig.stopLoss),   color: COLORS.loss },
          { label: 'Target', value: fmt(sig.takeProfit), color: COLORS.profit },
        ].map(({ label, value, color }) => (
          <View key={label} style={styles.priceCell}>
            <Text style={styles.priceLabel}>{label}</Text>
            <Text style={[styles.priceValue, { color }]}>${value}</Text>
          </View>
        ))}
      </View>

      {/* Stats row */}
      <View style={styles.statsRow}>
        <View style={[styles.rrBadge, { borderColor: COLORS.purple + '50' }]}>
          <Text style={[styles.rrText, { color: COLORS.purple }]}>1:{sig.riskReward.toFixed(1)}R</Text>
        </View>

        {/* Confidence bar */}
        <View style={styles.confWrap}>
          <View style={styles.confBar}>
            <View style={[styles.confFill, { width: `${sig.confidence}%` as any, backgroundColor: sideColor }]} />
          </View>
          <Text style={styles.confText}>{sig.confidence}%</Text>
        </View>

        {/* ML score */}
        {sig.indicators?.mlScore !== undefined && sig.indicators.mlScore > 0 && (
          <View style={[styles.mlBadge, { backgroundColor: sig.indicators.mlScore >= 0.6 ? COLORS.profit + '20' : COLORS.textDim + '20' }]}>
            <Text style={[styles.mlText, { color: sig.indicators.mlScore >= 0.6 ? COLORS.profit : COLORS.textMuted }]}>
              ML {sig.indicators.mlScore.toFixed(2)}
            </Text>
          </View>
        )}

        <Text style={styles.age}>{ageStr(sig.timestamp)}</Text>
      </View>

      {/* Live progress bar for PENDING */}
      {sig.status === 'PENDING' && pctToTP !== null && (
        <View style={styles.progressWrap}>
          <View style={styles.progressBar}>
            <View style={[styles.progressFill, {
              width: `${Math.max(0, Math.min(100, pctToTP))}%` as any,
              backgroundColor: (curR ?? 0) >= 0 ? COLORS.profit : COLORS.loss,
            }]} />
          </View>
          <View style={styles.progressLabels}>
            <Text style={[styles.progressLabel, { color: COLORS.loss }]}>SL ${fmt(sig.stopLoss)}</Text>
            {livePrice && <Text style={[styles.progressLabel, { color: (curR ?? 0) >= 0 ? COLORS.profit : COLORS.loss, fontWeight: '700' }]}>
              {curR !== null ? `${curR >= 0 ? '+' : ''}${curR.toFixed(2)}R` : ''} ${fmt(livePrice)}
            </Text>}
            <Text style={[styles.progressLabel, { color: COLORS.profit }]}>TP ${fmt(sig.takeProfit)}</Text>
          </View>
        </View>
      )}

      {/* Status badge */}
      {sig.status !== 'PENDING' && (
        <View style={[styles.statusBadge, { backgroundColor: statusColor + '20', borderColor: statusColor + '50' }]}>
          <Text style={[styles.statusText, { color: statusColor }]}>
            {sig.status === 'WIN' ? '✅ WIN' : sig.status === 'LOSS' ? '❌ LOSS' : '💤 EXPIRED'}
            {sig.rrAchieved !== undefined ? `  ${sig.rrAchieved >= 0 ? '+' : ''}${sig.rrAchieved}R` : ''}
          </Text>
        </View>
      )}

      {/* Top reasons */}
      {sig.reasons.length > 0 && (
        <View style={styles.reasons}>
          {sig.reasons.slice(0, 2).map((r, i) => (
            <View key={i} style={styles.reasonTag}>
              <Text style={styles.reasonText} numberOfLines={1}>{r}</Text>
            </View>
          ))}
        </View>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card:        { backgroundColor: COLORS.surface, borderRadius: RADIUS.md, marginHorizontal: SPACING.md, marginVertical: SPACING.xs, padding: SPACING.md, borderLeftWidth: 3, borderWidth: 1, borderColor: COLORS.border },
  header:      { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: SPACING.sm },
  headerLeft:  { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  pair:        { fontSize: 17, fontWeight: '800' },
  usdt:        { fontSize: 11, color: COLORS.textDim },
  tfBadge:     { backgroundColor: COLORS.card, borderRadius: RADIUS.sm, paddingHorizontal: 6, paddingVertical: 2, borderWidth: 1, borderColor: COLORS.border },
  tfText:      { fontSize: 10, color: COLORS.textMuted, fontWeight: '600' },
  tierIcon:    { fontSize: 14 },
  dirBadge:    { borderRadius: RADIUS.sm, paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1 },
  dirText:     { fontSize: 12, fontWeight: '800' },
  priceGrid:   { flexDirection: 'row', marginBottom: SPACING.sm },
  priceCell:   { flex: 1, alignItems: 'center' },
  priceLabel:  { fontSize: 10, color: COLORS.textMuted, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 2 },
  priceValue:  { fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums' as any] },
  statsRow:    { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, marginBottom: SPACING.xs },
  rrBadge:     { borderRadius: RADIUS.sm, paddingHorizontal: 6, paddingVertical: 2, borderWidth: 1 },
  rrText:      { fontSize: 11, fontWeight: '700' },
  confWrap:    { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 4 },
  confBar:     { flex: 1, height: 4, backgroundColor: COLORS.border, borderRadius: 2, overflow: 'hidden' },
  confFill:    { height: '100%', borderRadius: 2 },
  confText:    { fontSize: 11, color: COLORS.textMuted, minWidth: 28 },
  mlBadge:     { borderRadius: RADIUS.sm, paddingHorizontal: 5, paddingVertical: 2 },
  mlText:      { fontSize: 10, fontWeight: '600' },
  age:         { fontSize: 10, color: COLORS.textDim },
  progressWrap:{ marginTop: SPACING.xs },
  progressBar: { height: 4, backgroundColor: COLORS.border, borderRadius: 2, overflow: 'hidden', marginBottom: 4 },
  progressFill:{ height: '100%', borderRadius: 2 },
  progressLabels:{ flexDirection: 'row', justifyContent: 'space-between' },
  progressLabel: { fontSize: 9, color: COLORS.textMuted },
  statusBadge: { marginTop: SPACING.xs, borderRadius: RADIUS.sm, paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1, alignSelf: 'flex-start' },
  statusText:  { fontSize: 11, fontWeight: '700' },
  reasons:     { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: SPACING.xs },
  reasonTag:   { backgroundColor: COLORS.card, borderRadius: RADIUS.sm, paddingHorizontal: 6, paddingVertical: 2, borderWidth: 1, borderColor: COLORS.border },
  reasonText:  { fontSize: 10, color: COLORS.textMuted, maxWidth: 200 },
});
