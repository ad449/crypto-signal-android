/**
 * MarketOverview.tsx — Compact RSI market sentiment bar
 * Shows avg RSI, oversold/neutral/overbought counts
 */

import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { COLORS, FONTS } from '../shared/theme';

interface Props {
  avgRsi:     number;
  oversold:   number;
  neutral:    number;
  overbought: number;
  total:      number;
}

export default function MarketOverview({ avgRsi, oversold, neutral, overbought, total }: Props) {
  if (total === 0) return null;

  const sentiment = avgRsi < 35 ? { label: 'Oversold Market 🔥', color: COLORS.profit }
                  : avgRsi > 65 ? { label: 'Overbought Market', color: COLORS.loss }
                  :               { label: 'Neutral Market', color: COLORS.textMuted };

  const osWidth = total > 0 ? (oversold   / total) * 100 : 0;
  const ntWidth = total > 0 ? (neutral    / total) * 100 : 0;
  const obWidth = total > 0 ? (overbought / total) * 100 : 0;

  return (
    <View style={s.card}>
      <View style={s.row}>
        <Text style={s.title}>Market RSI</Text>
        <Text style={[s.avgRsi, { color: sentiment.color }]}>
          {avgRsi.toFixed(1)} — {sentiment.label}
        </Text>
      </View>

      {/* RSI distribution bar */}
      <View style={s.barContainer}>
        <View style={[s.barSegment, { flex: osWidth, backgroundColor: COLORS.profit }]} />
        <View style={[s.barSegment, { flex: ntWidth, backgroundColor: COLORS.border }]} />
        <View style={[s.barSegment, { flex: obWidth, backgroundColor: COLORS.loss }]} />
      </View>

      <View style={s.legend}>
        <LegendItem color={COLORS.profit} label={`Oversold (${oversold})`} />
        <LegendItem color={COLORS.border} label={`Neutral (${neutral})`} />
        <LegendItem color={COLORS.loss}   label={`Overbought (${overbought})`} />
      </View>

      {oversold >= 5 && (
        <Text style={s.alert}>
          🔥 {oversold} pairs oversold — signals expected soon!
        </Text>
      )}
    </View>
  );
}

function LegendItem({ color, label }: { color: string; label: string }) {
  return (
    <View style={s.legendItem}>
      <View style={[s.legendDot, { backgroundColor: color }]} />
      <Text style={s.legendLabel}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  card:         { backgroundColor: COLORS.surface, borderRadius: 12, marginHorizontal: 12,
                  marginBottom: 8, borderWidth: 1, borderColor: COLORS.border, padding: 12 },
  row:          { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  title:        { ...FONTS.bold, fontSize: 13, color: COLORS.text },
  avgRsi:       { ...FONTS.medium, fontSize: 12 },
  barContainer: { flexDirection: 'row', height: 6, borderRadius: 3, overflow: 'hidden', marginBottom: 8 },
  barSegment:   { height: '100%' },
  legend:       { flexDirection: 'row', justifyContent: 'space-between' },
  legendItem:   { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDot:    { width: 8, height: 8, borderRadius: 4 },
  legendLabel:  { ...FONTS.regular, fontSize: 11, color: COLORS.textMuted },
  alert:        { ...FONTS.bold, fontSize: 12, color: COLORS.profit,
                  marginTop: 8, textAlign: 'center' },
});
