import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import type { NearSignalPair } from '../shared/types';
import { COLORS, RADIUS, SPACING } from '../shared/theme';

interface Props { item: NearSignalPair; rank: number }

export default function NearSignalCard({ item, rank }: Props) {
  const isShort  = item.type === 'SHORT';
  const sc       = item.score;
  const scoreColor = sc >= 80 ? COLORS.profit : sc >= 60 ? COLORS.warning : COLORS.textMuted;
  const sideColor  = isShort ? COLORS.loss : COLORS.profit;
  const accentOpacity = rank === 0 ? 1 : rank === 1 ? 0.6 : 0.3;

  return (
    <View style={[styles.card, { borderLeftColor: sideColor + Math.round(accentOpacity * 255).toString(16).padStart(2,'0') }]}>
      {/* Top row */}
      <View style={styles.row}>
        <Text style={styles.pair}>{item.pair.replace('USDT','')}<Text style={styles.usdt}>/USDT</Text></Text>
        <View style={[styles.tfBadge, { borderColor: COLORS.border }]}>
          <Text style={styles.tfText}>{item.timeframe.toUpperCase()}</Text>
        </View>
        <View style={[styles.typeBadge, { backgroundColor: sideColor + '18', borderColor: sideColor + '50' }]}>
          <Text style={[styles.typeText, { color: sideColor }]}>{isShort ? '▼' : '▲'} {item.type}</Text>
        </View>
        <View style={[styles.scoreBadge, { backgroundColor: scoreColor + '18', borderColor: scoreColor + '50' }]}>
          <Text style={[styles.scoreText, { color: scoreColor }]}>{item.score}%</Text>
        </View>
      </View>

      {/* Middle row */}
      <View style={[styles.row, { marginTop: 4 }]}>
        <Text style={styles.price}>{item.priceStr}</Text>
        <Text style={[styles.stat, { color: COLORS.info }]}>RSI {item.rsi.toFixed(0)}</Text>
        {item.adx >= 20 && <Text style={[styles.stat, { color: item.adx >= 25 ? COLORS.profit : COLORS.warning }]}>ADX {item.adx.toFixed(0)}</Text>}
        <Text style={[styles.stat, { color: COLORS.textDim, marginLeft: 'auto' }]}>{item.pctToEma21.toFixed(1)}% to EMA21</Text>
      </View>

      {/* Score bar */}
      <View style={styles.barWrap}>
        <View style={[styles.barFill, { width: `${item.score}%` as any, backgroundColor: scoreColor }]} />
      </View>

      {/* Reasons */}
      {item.reasons.length > 0 && (
        <View style={styles.reasons}>
          {item.reasons.map((r, i) => (
            <View key={i} style={styles.reasonTag}>
              <Text style={styles.reasonText}>{r}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card:       { backgroundColor: COLORS.surface, borderRadius: RADIUS.md, padding: SPACING.sm, borderLeftWidth: 3, borderWidth: 1, borderColor: COLORS.border, marginBottom: SPACING.xs },
  row:        { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  pair:       { fontSize: 14, fontWeight: '800', color: COLORS.text },
  usdt:       { fontSize: 10, color: COLORS.textDim },
  tfBadge:    { backgroundColor: COLORS.card, borderRadius: RADIUS.sm, paddingHorizontal: 5, paddingVertical: 1, borderWidth: 1 },
  tfText:     { fontSize: 9, color: COLORS.textMuted, fontWeight: '600' },
  typeBadge:  { borderRadius: RADIUS.sm, paddingHorizontal: 6, paddingVertical: 2, borderWidth: 1 },
  typeText:   { fontSize: 10, fontWeight: '800' },
  scoreBadge: { borderRadius: RADIUS.sm, paddingHorizontal: 6, paddingVertical: 2, borderWidth: 1, marginLeft: 'auto' },
  scoreText:  { fontSize: 11, fontWeight: '900' },
  price:      { fontSize: 12, fontWeight: '700', color: COLORS.textSecond },
  stat:       { fontSize: 10 },
  barWrap:    { height: 3, backgroundColor: COLORS.border, borderRadius: 2, overflow: 'hidden', marginVertical: 4 },
  barFill:    { height: '100%', borderRadius: 2 },
  reasons:    { flexDirection: 'row', flexWrap: 'wrap', gap: 3 },
  reasonTag:  { backgroundColor: COLORS.card, borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1 },
  reasonText: { fontSize: 9, color: COLORS.textMuted },
});
