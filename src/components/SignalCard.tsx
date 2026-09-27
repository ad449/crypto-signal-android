/**
 * SignalCard.tsx — Full signal card matching the Firefox extension UI
 * Shows: tier badge, pair, TF, confidence, entry/SL/TP, trailing stop,
 *        RSI values, patterns, FVG, reasons
 */

import React, { useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity,
  Linking, LayoutAnimation, Platform, UIManager,
} from 'react-native';
import type { Signal } from '../shared/types';
import { COLORS, FONTS } from '../shared/theme';

// Enable LayoutAnimation on Android
if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

interface Props {
  signal: Signal;
}

export default function SignalCard({ signal: sig }: Props) {
  const [expanded, setExpanded] = useState(false);

  const toggle = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpanded(e => !e);
  };

  // ── Derived values ──────────────────────────────────────────────────────────
  const isLong    = sig.type === 'LONG';
  const slDist    = Math.abs(sig.entry - sig.stopLoss);
  const slPct     = slDist > 0 ? ((slDist / sig.entry) * 100).toFixed(2) : '0';
  const posSize   = slDist > 0 ? Math.round(1.0 / (slDist / sig.entry)) : 0;

  const tierColor = sig.tier === 'GOLDEN' ? COLORS.golden
                  : sig.tier === 'SILVER' ? COLORS.silver
                  : COLORS.accent;
  const tierIcon  = sig.tier === 'GOLDEN' ? '🏆'
                  : sig.tier === 'SILVER' ? '🥈' : '⚡';
  const dirColor  = isLong ? COLORS.profit : COLORS.loss;
  const dirIcon   = isLong ? '📈' : '📉';

  const confColor = sig.confidence >= 85 ? COLORS.profit
                  : sig.confidence >= 70 ? COLORS.warning
                  : COLORS.textMuted;

  const patterns  = sig.indicators?.patterns ?? [];
  const fvg       = sig.indicators?.fvg;
  const rsi4h     = sig.indicators?.rsi_4h;
  const rsi1d     = sig.indicators?.rsi_1d;
  const rsiNow    = sig.indicators?.rsi;

  // Age
  const ageMs  = Date.now() - sig.timestamp;
  const ageMins= Math.floor(ageMs / 60000);
  const ageStr = ageMins < 60
    ? `${ageMins}m ago`
    : `${Math.floor(ageMins / 60)}h ${ageMins % 60}m ago`;

  // TradingView link
  const openTV = () => {
    const symbol = sig.pair.replace('USDT', 'USDT');
    const url = `https://www.tradingview.com/chart/?symbol=BINANCE:${symbol}&interval=${tvInterval(sig.timeframe)}`;
    Linking.openURL(url);
  };

  return (
    <TouchableOpacity
      style={[s.card, { borderLeftColor: tierColor }]}
      onPress={toggle}
      activeOpacity={0.85}
    >
      {/* ── Row 1: Tier + Pair + TF + Age ────────────────────────────────── */}
      <View style={s.row1}>
        <View style={s.row1Left}>
          <View style={[s.tierBadge, { backgroundColor: tierColor + '22', borderColor: tierColor }]}>
            <Text style={[s.tierText, { color: tierColor }]}>{tierIcon} {sig.tier}</Text>
          </View>
          <View style={[s.dirBadge, { backgroundColor: dirColor + '22', borderColor: dirColor }]}>
            <Text style={[s.dirText, { color: dirColor }]}>{dirIcon} {sig.type}</Text>
          </View>
        </View>
        <Text style={s.ageText}>{ageStr}</Text>
      </View>

      {/* ── Row 2: Pair + TF + Confidence ────────────────────────────────── */}
      <View style={s.row2}>
        <Text style={s.pairText}>{sig.pair.replace('USDT', '/USDT')}</Text>
        <Text style={s.tfBadge}>{sig.timeframe.toUpperCase()}</Text>
        <View style={s.confBadge}>
          <Text style={[s.confText, { color: confColor }]}>{sig.confidence}%</Text>
        </View>
      </View>

      {/* ── Row 3: Entry / SL / TP ───────────────────────────────────────── */}
      <View style={s.priceRow}>
        <PriceBox label="Entry"  value={fmt(sig.entry)}      color={COLORS.text} />
        <PriceBox label="SL"     value={fmt(sig.stopLoss)}   color={COLORS.loss} />
        <PriceBox label="TP"     value={fmt(sig.takeProfit)} color={COLORS.profit} />
        <PriceBox label="R:R"    value={`1:${sig.riskReward}`} color={COLORS.accent} />
      </View>

      {/* ── Trailing Stop panel ──────────────────────────────────────────── */}
      {sig.trailActivate > 0 && (
        <View style={s.trailPanel}>
          <Text style={s.trailTitle}>🎯 TRAILING STOP</Text>
          <View style={s.trailRow}>
            <Text style={s.trailLabel}>Activates @</Text>
            <Text style={s.trailValue}>${fmt(sig.trailActivate)}</Text>
            <Text style={s.trailLabel}>  Trail gap</Text>
            <Text style={s.trailValue}>${fmt(sig.trailDistance)}</Text>
          </View>
          <Text style={s.trailSub}>
            +{(0.8).toFixed(1)}R move activates · trails {(0.5).toFixed(1)}R below peak
          </Text>
        </View>
      )}

      {/* ── RSI row ─────────────────────────────────────────────────────── */}
      <View style={s.rsiRow}>
        <RsiChip label={sig.timeframe} value={rsiNow} />
        {rsi4h  != null && <RsiChip label="4h"  value={rsi4h} />}
        {rsi1d  != null && <RsiChip label="1d"  value={rsi1d} />}
      </View>

      {/* ── Pattern badges ───────────────────────────────────────────────── */}
      {patterns.length > 0 && (
        <View style={s.patternRow}>
          {patterns.map((p, i) => (
            <View key={i} style={s.patternBadge}>
              <Text style={s.patternText}>{p}</Text>
            </View>
          ))}
          {fvg && (
            <View style={[s.patternBadge, s.fvgBadge]}>
              <Text style={[s.patternText, { color: COLORS.warning }]}>{fvg.slice(0, 30)}</Text>
            </View>
          )}
        </View>
      )}

      {/* ── Expanded: reasons + position sizing + TV button ─────────────── */}
      {expanded && (
        <View style={s.expanded}>
          {/* Reasons */}
          <View style={s.divider} />
          <Text style={s.expandedSectionTitle}>Reasons</Text>
          {sig.reasons.map((r, i) => (
            <Text key={i} style={s.reasonText}>• {r}</Text>
          ))}

          {/* Position sizing */}
          <View style={s.divider} />
          <Text style={s.expandedSectionTitle}>Position Sizing</Text>
          <View style={s.posRow}>
            <PosBox label="SL Distance" value={`${slPct}%`} />
            <PosBox label="Pos (risk $1)" value={`$${posSize}`} />
            <PosBox label="Pos (5x lev)" value={`$${posSize * 5}`} />
          </View>

          {/* EMA stack */}
          {sig.indicators?.emaStack && (
            <>
              <View style={s.divider} />
              <Text style={s.expandedSectionTitle}>EMA Stack</Text>
              <Text style={s.reasonText}>{sig.indicators.emaStack}</Text>
            </>
          )}

          {/* TradingView button */}
          <TouchableOpacity style={s.tvBtn} onPress={openTV}>
            <Text style={s.tvBtnText}>📊 Open in TradingView</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Expand chevron */}
      <View style={s.chevronRow}>
        <Text style={s.chevron}>{expanded ? '▲ less' : '▼ more'}</Text>
      </View>
    </TouchableOpacity>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function PriceBox({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <View style={s.priceBox}>
      <Text style={s.priceLabel}>{label}</Text>
      <Text style={[s.priceValue, { color }]}>{value}</Text>
    </View>
  );
}

function RsiChip({ label, value }: { label: string; value: number | null | undefined }) {
  if (value == null || isNaN(value)) return null;
  const color = value < 30 ? COLORS.profit : value < 35 ? COLORS.warning : COLORS.textMuted;
  return (
    <View style={[s.rsiChip, { borderColor: color + '66' }]}>
      <Text style={[s.rsiLabel, { color: COLORS.textMuted }]}>{label}</Text>
      <Text style={[s.rsiValue, { color }]}>{value.toFixed(1)}</Text>
    </View>
  );
}

function PosBox({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.posBox}>
      <Text style={s.posValue}>{value}</Text>
      <Text style={s.posLabel}>{label}</Text>
    </View>
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function fmt(n: number): string {
  if (!n || isNaN(n)) return '—';
  if (n >= 1000)  return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (n >= 1)     return n.toFixed(4);
  if (n >= 0.01)  return n.toFixed(5);
  return n.toFixed(8);
}

function tvInterval(tf: string): string {
  const map: Record<string, string> = { '15m': '15', '30m': '30', '4h': '240', '6h': '360' };
  return map[tf] ?? '60';
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  card:               { backgroundColor: COLORS.surface, borderRadius: 14, marginBottom: 10,
                        borderWidth: 1, borderColor: COLORS.border, borderLeftWidth: 3,
                        overflow: 'hidden' },
  row1:               { flexDirection: 'row', justifyContent: 'space-between',
                        alignItems: 'center', paddingHorizontal: 12, paddingTop: 12, paddingBottom: 6 },
  row1Left:           { flexDirection: 'row', gap: 6 },
  tierBadge:          { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20, borderWidth: 1 },
  tierText:           { ...FONTS.bold, fontSize: 11 },
  dirBadge:           { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20, borderWidth: 1 },
  dirText:            { ...FONTS.bold, fontSize: 11 },
  ageText:            { ...FONTS.regular, fontSize: 11, color: COLORS.textMuted },
  row2:               { flexDirection: 'row', alignItems: 'center', gap: 8,
                        paddingHorizontal: 12, paddingBottom: 8 },
  pairText:           { ...FONTS.bold, fontSize: 20, color: COLORS.text, flex: 1 },
  tfBadge:            { ...FONTS.medium, fontSize: 12, color: COLORS.accent,
                        backgroundColor: COLORS.accent + '22', paddingHorizontal: 8,
                        paddingVertical: 3, borderRadius: 8 },
  confBadge:          { paddingHorizontal: 8, paddingVertical: 3,
                        backgroundColor: COLORS.bg, borderRadius: 8 },
  confText:           { ...FONTS.bold, fontSize: 13 },
  priceRow:           { flexDirection: 'row', paddingHorizontal: 8, paddingBottom: 8, gap: 4 },
  priceBox:           { flex: 1, backgroundColor: COLORS.bg, borderRadius: 8,
                        padding: 8, alignItems: 'center', borderWidth: 1, borderColor: COLORS.border },
  priceLabel:         { ...FONTS.regular, fontSize: 10, color: COLORS.textMuted },
  priceValue:         { ...FONTS.bold, fontSize: 12, marginTop: 2 },
  trailPanel:         { marginHorizontal: 10, marginBottom: 8, backgroundColor: '#0d2818',
                        borderRadius: 10, borderWidth: 1, borderColor: COLORS.profit + '44',
                        padding: 10 },
  trailTitle:         { ...FONTS.bold, fontSize: 12, color: COLORS.profit, marginBottom: 6 },
  trailRow:           { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4 },
  trailLabel:         { ...FONTS.regular, fontSize: 11, color: COLORS.textMuted },
  trailValue:         { ...FONTS.bold, fontSize: 12, color: COLORS.profit },
  trailSub:           { ...FONTS.regular, fontSize: 11, color: COLORS.textMuted, marginTop: 4 },
  rsiRow:             { flexDirection: 'row', gap: 6, paddingHorizontal: 12, paddingBottom: 8 },
  rsiChip:            { flexDirection: 'row', alignItems: 'center', gap: 4,
                        backgroundColor: COLORS.bg, borderRadius: 8, borderWidth: 1,
                        paddingHorizontal: 8, paddingVertical: 4 },
  rsiLabel:           { ...FONTS.regular, fontSize: 10 },
  rsiValue:           { ...FONTS.bold, fontSize: 12 },
  patternRow:         { flexDirection: 'row', flexWrap: 'wrap', gap: 5,
                        paddingHorizontal: 12, paddingBottom: 8 },
  patternBadge:       { backgroundColor: COLORS.accent + '18', borderRadius: 6,
                        paddingHorizontal: 8, paddingVertical: 3,
                        borderWidth: 1, borderColor: COLORS.accent + '44' },
  fvgBadge:           { backgroundColor: COLORS.warning + '18', borderColor: COLORS.warning + '44' },
  patternText:        { ...FONTS.medium, fontSize: 11, color: COLORS.accent },
  expanded:           { paddingHorizontal: 12, paddingBottom: 8 },
  divider:            { height: 1, backgroundColor: COLORS.border, marginVertical: 10 },
  expandedSectionTitle:{ ...FONTS.bold, fontSize: 12, color: COLORS.textMuted,
                         textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 6 },
  reasonText:         { ...FONTS.regular, fontSize: 13, color: COLORS.text, marginBottom: 3, lineHeight: 20 },
  posRow:             { flexDirection: 'row', gap: 8 },
  posBox:             { flex: 1, backgroundColor: COLORS.bg, borderRadius: 8,
                        padding: 10, alignItems: 'center', borderWidth: 1, borderColor: COLORS.border },
  posValue:           { ...FONTS.bold, fontSize: 14, color: COLORS.accent },
  posLabel:           { ...FONTS.regular, fontSize: 10, color: COLORS.textMuted, marginTop: 3, textAlign: 'center' },
  tvBtn:              { marginTop: 12, backgroundColor: COLORS.accent + '22',
                        borderRadius: 10, paddingVertical: 12,
                        alignItems: 'center', borderWidth: 1, borderColor: COLORS.accent + '66' },
  tvBtnText:          { ...FONTS.bold, fontSize: 14, color: COLORS.accent },
  chevronRow:         { alignItems: 'center', paddingVertical: 6, borderTopWidth: 1, borderTopColor: COLORS.border },
  chevron:            { ...FONTS.regular, fontSize: 11, color: COLORS.textMuted },
});
