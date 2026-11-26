import React, { useState, useEffect } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity } from 'react-native';
import { onEngineStatus, getMarketPulse, getNearSignals } from '../engine/engineManager';
import NearSignalCard from '../components/NearSignalCard';
import EngineStatusBar from '../components/EngineStatusBar';
import type { EngineStatus, MarketPulse, NearSignalPair } from '../shared/types';
import { COLORS, SPACING, RADIUS } from '../shared/theme';

function IndicatorPill({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <View style={[styles.pill, { borderColor: color + '40' }]}>
      <Text style={styles.pillLabel}>{label}</Text>
      <Text style={[styles.pillValue, { color }]}>{value}</Text>
    </View>
  );
}

export default function MarketScreen() {
  const [status,  setStatus]  = useState<EngineStatus>({ connected:false,bootstrapped:false,pairs:0,streams:0,mode:'SHORT',marketTrend:'bearish',btcPrice:0,lastUpdate:0 });
  const [pulse,   setPulse]   = useState<MarketPulse | null>(null);
  const [near,    setNear]    = useState<NearSignalPair[]>([]);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const unsub = onEngineStatus(s => {
      setStatus(s);
      setPulse(getMarketPulse());
      setNear(getNearSignals(8));
    });
    return unsub;
  }, []);

  useEffect(() => {
    const t = setInterval(() => {
      setPulse(getMarketPulse());
      setNear(getNearSignals(8));
      setRefresh(r => r + 1);
    }, 60_000);
    return () => clearInterval(t);
  }, []);

  const scores = pulse?.scores ?? {};
  const totalScore = Object.values(scores).reduce((a, b) => a + (b ?? 0), 0) || 1;
  const REGIME_ORDER = ['TRENDING_BULL','RECOVERING','RANGING','WEAKENING','TRENDING_BEAR'] as const;
  const REGIME_COLORS: Record<string, string> = {
    TRENDING_BULL: COLORS.profit, RECOVERING: '#56d364',
    RANGING: COLORS.warning, WEAKENING: '#e88c2a', TRENDING_BEAR: COLORS.loss,
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 100 }}>
      <EngineStatusBar status={status} />

      {!pulse ? (
        <View style={styles.loading}>
          <Text style={styles.loadingText}>
            {status.bootstrapped ? 'Computing market regime…' : 'Loading market data…'}
          </Text>
        </View>
      ) : (
        <>
          {/* ── Main regime card ── */}
          <View style={[styles.regimeCard, { borderColor: pulse.regimeColor + '40', backgroundColor: pulse.regimeColor + '0d' }]}>
            <View style={styles.regimeRow}>
              <Text style={styles.regimeEmoji}>{pulse.regimeEmoji}</Text>
              <View style={{ flex: 1 }}>
                <Text style={[styles.regimeLabel, { color: pulse.regimeColor }]}>{pulse.regimeLabel}</Text>
                <Text style={styles.regimeMeaning}>{pulse.whatItMeans}</Text>
              </View>
              <View>
                <Text style={[styles.btcPrice, { color: COLORS.text }]}>
                  ${pulse.btcPrice > 0 ? pulse.btcPrice.toLocaleString('en-US',{maximumFractionDigits:0}) : '—'}
                </Text>
                <View style={[styles.biasBadge, {
                  backgroundColor: pulse.signalBias === 'LONG' ? COLORS.profit + '20' : pulse.signalBias === 'SHORT' ? COLORS.loss + '20' : COLORS.textMuted + '20',
                  borderColor: pulse.signalBias === 'LONG' ? COLORS.profit + '50' : pulse.signalBias === 'SHORT' ? COLORS.loss + '50' : COLORS.border,
                }]}>
                  <Text style={[styles.biasText, { color: pulse.signalBias === 'LONG' ? COLORS.profit : pulse.signalBias === 'SHORT' ? COLORS.loss : COLORS.textMuted }]}>
                    {pulse.signalBias === 'LONG' ? '▲' : pulse.signalBias === 'SHORT' ? '▼' : '—'} {pulse.signalBias}
                  </Text>
                </View>
              </View>
            </View>

            {/* Confidence bar */}
            <View style={styles.confSection}>
              <View style={styles.confHeader}>
                <Text style={styles.confLabel}>Confidence</Text>
                <Text style={[styles.confPct, { color: pulse.regimeColor }]}>{pulse.confidence}%</Text>
              </View>
              <View style={styles.confBar}>
                <View style={[styles.confFill, { width: `${pulse.confidence}%` as any, backgroundColor: pulse.regimeColor }]} />
              </View>
            </View>

            {/* Regime distribution */}
            <View style={styles.distSection}>
              <Text style={styles.distLabel}>Regime distribution</Text>
              <View style={styles.distBar}>
                {REGIME_ORDER.map(r => {
                  const pct = ((scores[r] ?? 0) / totalScore) * 100;
                  return <View key={r} style={[styles.distSegment, { width: `${pct}%` as any, backgroundColor: REGIME_COLORS[r] }]} />;
                })}
              </View>
              <View style={styles.distLegend}>
                {REGIME_ORDER.map(r => (
                  <View key={r} style={styles.distLegendItem}>
                    <View style={[styles.distDot, { backgroundColor: REGIME_COLORS[r] }]} />
                    <Text style={[styles.distLegendText, { color: REGIME_COLORS[r] }]}>{r.replace('_',' ').replace('ING','').substring(0,6)}</Text>
                  </View>
                ))}
              </View>
            </View>
          </View>

          {/* ── Indicator pills ── */}
          <View style={styles.pillsGrid}>
            <IndicatorPill label="RSI 4h"      value={pulse.indicators.rsi4h.toFixed(1)}   color={pulse.indicators.rsi4h >= 60 ? COLORS.loss : pulse.indicators.rsi4h <= 40 ? COLORS.profit : COLORS.textMuted} />
            <IndicatorPill label="ADX"          value={pulse.indicators.adx.toFixed(1)}    color={pulse.indicators.adx >= 35 ? COLORS.profit : pulse.indicators.adx >= 25 ? COLORS.warning : COLORS.loss} />
            <IndicatorPill label="EMA200 slope" value={`${pulse.indicators.ema200Slope >= 0 ? '+' : ''}${pulse.indicators.ema200Slope.toFixed(2)}%`} color={pulse.indicators.ema200Slope > 0 ? COLORS.profit : pulse.indicators.ema200Slope > -0.5 ? COLORS.warning : COLORS.loss} />
            <IndicatorPill label="vs EMA20 4h"  value={`${pulse.indicators.pctVsEma20 >= 0 ? '+' : ''}${pulse.indicators.pctVsEma20.toFixed(1)}%`} color={pulse.indicators.pctVsEma20 > 0 ? COLORS.profit : pulse.indicators.pctVsEma20 > -3 ? COLORS.warning : COLORS.loss} />
            <IndicatorPill label="vs EMA50 4h"  value={`${pulse.indicators.pctVsEma50 >= 0 ? '+' : ''}${pulse.indicators.pctVsEma50.toFixed(1)}%`} color={pulse.indicators.pctVsEma50 > 0 ? COLORS.profit : pulse.indicators.pctVsEma50 > -5 ? COLORS.warning : COLORS.loss} />
            <IndicatorPill label="MACD hist"    value={pulse.indicators.macdHist >= 0 ? `+${pulse.indicators.macdHist.toFixed(1)}` : pulse.indicators.macdHist.toFixed(1)} color={pulse.indicators.macdHist >= 0 ? COLORS.profit : COLORS.loss} />
          </View>

          {/* ── Near signals ── */}
          {near.length > 0 && (
            <View style={styles.nearSection}>
              <Text style={styles.sectionTitle}>👀 Pairs to Watch</Text>
              {near.map((p, i) => <NearSignalCard key={`${p.pair}_${p.timeframe}`} item={p} rank={i} />)}
            </View>
          )}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container:    { flex: 1, backgroundColor: COLORS.bg },
  loading:      { padding: 40, alignItems: 'center' },
  loadingText:  { color: COLORS.textMuted, fontSize: 14 },
  regimeCard:   { margin: SPACING.md, borderRadius: RADIUS.lg, padding: SPACING.md, borderWidth: 1.5 },
  regimeRow:    { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.md, marginBottom: SPACING.md },
  regimeEmoji:  { fontSize: 40 },
  regimeLabel:  { fontSize: 20, fontWeight: '900' },
  regimeMeaning:{ fontSize: 12, color: COLORS.textMuted, marginTop: 3, lineHeight: 17 },
  btcPrice:     { fontSize: 18, fontWeight: '900', textAlign: 'right' },
  biasBadge:    { borderRadius: RADIUS.full, paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1, marginTop: 4, alignSelf: 'flex-end' },
  biasText:     { fontSize: 11, fontWeight: '800' },
  confSection:  { marginBottom: SPACING.sm },
  confHeader:   { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  confLabel:    { fontSize: 10, color: COLORS.textMuted, textTransform: 'uppercase', letterSpacing: 0.5 },
  confPct:      { fontSize: 11, fontWeight: '800' },
  confBar:      { height: 6, backgroundColor: COLORS.border, borderRadius: 3, overflow: 'hidden' },
  confFill:     { height: '100%', borderRadius: 3 },
  distSection:  { marginTop: SPACING.xs },
  distLabel:    { fontSize: 10, color: COLORS.textMuted, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 5 },
  distBar:      { height: 6, flexDirection: 'row', backgroundColor: COLORS.border, borderRadius: 3, overflow: 'hidden', marginBottom: 6 },
  distSegment:  { height: '100%' },
  distLegend:   { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  distLegendItem:{ flexDirection: 'row', alignItems: 'center', gap: 3 },
  distDot:      { width: 6, height: 6, borderRadius: 3 },
  distLegendText:{ fontSize: 9 },
  pillsGrid:    { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs, paddingHorizontal: SPACING.md, marginBottom: SPACING.md },
  pill:         { backgroundColor: COLORS.surface, borderRadius: RADIUS.md, padding: SPACING.sm, borderWidth: 1, alignItems: 'center', minWidth: 90, flex: 1 },
  pillLabel:    { fontSize: 9, color: COLORS.textDim, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 3 },
  pillValue:    { fontSize: 14, fontWeight: '800' },
  nearSection:  { paddingHorizontal: SPACING.md },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: COLORS.textMuted, marginBottom: SPACING.sm },
});
