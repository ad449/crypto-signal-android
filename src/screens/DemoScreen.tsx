import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, ScrollView, StyleSheet, TouchableOpacity,
  RefreshControl, Alert,
} from 'react-native';
import { getDemoSnapshot, resetDemoAccount, closeDemoPosition } from '../engine/engineManager';
import type { DemoSnapshot, DemoPosition, DemoTrade } from '../engine/demoTrader';
import { COLORS, SPACING, RADIUS } from '../shared/theme';

function fmt(n: number): string {
  if (n >= 10000) return n.toLocaleString('en-US', { maximumFractionDigits: 0 });
  if (n >= 1000)  return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (n >= 1)     return n.toFixed(4);
  if (n >= 0.01)  return n.toFixed(5);
  return n.toFixed(8);
}
const c = (n: number) => n >= 0 ? COLORS.profit : COLORS.loss;
const signed = (n: number, decimals = 3) => `${n >= 0 ? '+' : ''}$${Math.abs(n).toFixed(decimals)}`;

export default function DemoScreen() {
  const [snap, setSnap]       = useState<DemoSnapshot | null>(null);
  const [refreshing, setRef]  = useState(false);

  const load = useCallback(() => { setSnap(getDemoSnapshot()); }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 10_000);
    return () => clearInterval(t);
  }, [load]);

  const onRefresh = useCallback(() => {
    setRef(true); load(); setTimeout(() => setRef(false), 600);
  }, [load]);

  const handleReset = () => Alert.alert(
    'Reset Demo Account',
    'Reset to $200? All trades will be cleared.',
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Reset', style: 'destructive', onPress: () => { resetDemoAccount(); load(); } },
    ],
  );

  const handleClose = (pos: DemoPosition) => Alert.alert(
    `Close ${pos.symbol}?`,
    `Close ${pos.side} at market price? Current P&L: ${signed(pos.pnl)}`,
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Close', style: 'destructive', onPress: () => {
        closeDemoPosition(pos.id, pos.mark);
        load();
      }},
    ],
  );

  if (!snap) return (
    <View style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
      <Text style={{ color: COLORS.textMuted }}>Loading demo account…</Text>
    </View>
  );

  const returnColor = snap.returnPct >= 0 ? COLORS.profit : COLORS.loss;

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 100 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} />}>

      {/* ── Header ── */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>💹 Demo Account</Text>
          <Text style={styles.headerSub}>$10 margin × 5x leverage · Auto trades on signal</Text>
        </View>
        <TouchableOpacity style={styles.resetBtn} onPress={handleReset}>
          <Text style={styles.resetText}>Reset</Text>
        </TouchableOpacity>
      </View>

      {/* ── Balance grid ── */}
      <View style={styles.balGrid}>
        <View style={[styles.bigCard, { borderColor: returnColor + '40' }]}>
          <Text style={styles.bigLabel}>EQUITY</Text>
          <Text style={[styles.bigVal, { color: returnColor }]}>${snap.equity.toFixed(2)}</Text>
          <Text style={[styles.bigSub, { color: returnColor }]}>
            {snap.returnPct >= 0 ? '+' : ''}{snap.returnPct.toFixed(2)}% return
          </Text>
        </View>
        <View style={styles.smallCards}>
          {[
            { label: 'Balance',    val: `$${snap.balance.toFixed(2)}`,             color: COLORS.text },
            { label: 'Unrealized', val: signed(snap.unrealizedPnl),                color: c(snap.unrealizedPnl) },
            { label: 'Closed P&L', val: signed(snap.closedPnl),                    color: c(snap.closedPnl) },
            { label: 'Locked',     val: `$${snap.lockedMargin.toFixed(0)} margin`, color: COLORS.warning },
          ].map(({ label, val, color }) => (
            <View key={label} style={styles.smallCard}>
              <Text style={styles.smallLabel}>{label}</Text>
              <Text style={[styles.smallVal, { color }]}>{val}</Text>
            </View>
          ))}
        </View>
      </View>

      {/* ── Stats row ── */}
      {snap.stats.total > 0 && (
        <View style={styles.statsRow}>
          {[
            { label: 'Trades', val: String(snap.stats.total),    col: COLORS.text },
            { label: 'Wins',   val: String(snap.stats.wins),     col: COLORS.profit },
            { label: 'Losses', val: String(snap.stats.losses),   col: COLORS.loss },
            { label: 'Win %',  val: `${snap.stats.winRate}%`,    col: snap.stats.winRate >= 50 ? COLORS.profit : COLORS.warning },
            { label: 'Avg Win',  val: signed(snap.stats.avgWin, 2),  col: COLORS.profit },
            { label: 'Avg Loss', val: signed(snap.stats.avgLoss, 2), col: COLORS.loss },
          ].map(({ label, val, col }) => (
            <View key={label} style={styles.statCell}>
              <Text style={[styles.statVal, { color: col }]}>{val}</Text>
              <Text style={styles.statLabel}>{label}</Text>
            </View>
          ))}
        </View>
      )}

      {/* ── Open positions ── */}
      {snap.openPositions.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>📈 Open Positions ({snap.openPositions.length}/{5})</Text>
          {snap.openPositions.map(pos => {
            const isLong   = pos.side === 'LONG';
            const sideCol  = isLong ? COLORS.profit : COLORS.loss;
            const pnlCol   = c(pos.pnl);
            const tpDist   = Math.abs(pos.tp - pos.entry);
            const pct      = tpDist > 0 ? Math.min(100, Math.max(-50,
              isLong ? (pos.mark - pos.entry) / tpDist * 100 : (pos.entry - pos.mark) / tpDist * 100
            )) : 0;
            const pnlPct   = pos.margin > 0 ? pos.pnl / pos.margin * 100 : 0;

            return (
              <View key={pos.id} style={[styles.posCard, { borderLeftColor: sideCol }]}>
                {/* Top */}
                <View style={styles.posTop}>
                  <View style={styles.posTopLeft}>
                    <Text style={styles.posSymbol}>{pos.symbol.replace('USDT', '')}</Text>
                    <View style={[styles.posBadge, { backgroundColor: sideCol + '20', borderColor: sideCol + '50' }]}>
                      <Text style={[styles.posBadgeText, { color: sideCol }]}>{isLong ? '▲' : '▼'} {pos.side}</Text>
                    </View>
                    <Text style={styles.posMeta}>{pos.timeframe} · {pos.confidence}%</Text>
                    {pos.trailActive && <Text style={{ fontSize: 9, color: '#26a69a' }}>🎯 Trail</Text>}
                  </View>
                  <View style={styles.posTopRight}>
                    <Text style={[styles.posPnl, { color: pnlCol }]}>{pos.pnl >= 0 ? '+' : ''}{pos.pnl.toFixed(3)}</Text>
                    <Text style={[styles.posPnlPct, { color: pnlCol }]}>{pnlPct >= 0 ? '+' : ''}{pnlPct.toFixed(1)}%</Text>
                  </View>
                </View>

                {/* Price row */}
                <View style={styles.posPrices}>
                  {[
                    { l: 'Entry', v: fmt(pos.entry), col: COLORS.textSecond },
                    { l: 'Mark',  v: fmt(pos.mark),  col: pnlCol },
                    { l: 'SL',    v: fmt(pos.sl),     col: COLORS.loss },
                    { l: 'TP',    v: fmt(pos.tp),     col: COLORS.profit },
                  ].map(({ l, v, col }) => (
                    <View key={l} style={styles.priceCell}>
                      <Text style={styles.priceLbl}>{l}</Text>
                      <Text style={[styles.priceVal, { color: col }]}>${v}</Text>
                    </View>
                  ))}
                </View>

                {/* Progress bar */}
                <View style={styles.progressBar}>
                  <View style={[styles.progressFill, {
                    width: `${Math.max(0, Math.min(100, pct))}%` as any,
                    backgroundColor: pos.pnl >= 0 ? COLORS.profit : COLORS.loss,
                  }]} />
                </View>
                <Text style={styles.progressNote}>{pct.toFixed(0)}% to TP · {pos.strategy}</Text>

                {/* Close button */}
                <TouchableOpacity style={styles.closeBtn} onPress={() => handleClose(pos)}>
                  <Text style={styles.closeBtnText}>Close at Market</Text>
                </TouchableOpacity>
              </View>
            );
          })}
        </View>
      )}

      {/* ── Trade history ── */}
      {snap.tradeHistory.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>📋 Closed Trades ({snap.stats.total})</Text>
          {snap.tradeHistory.map(t => (
            <View key={t.id} style={styles.tradeRow}>
              <Text style={{ fontSize: 14 }}>{t.result === 'WIN' ? '✅' : '❌'}</Text>
              <Text style={styles.tradeSym}>{t.symbol.replace('USDT', '')}</Text>
              <Text style={[styles.tradeSide, { color: t.side === 'LONG' ? COLORS.profit : COLORS.loss }]}>{t.side === 'LONG' ? 'L' : 'S'}</Text>
              <Text style={styles.tradeTF}>{t.timeframe}</Text>
              <Text style={styles.tradeEntry}>${fmt(t.entry)}</Text>
              <Text style={styles.tradeArrow}>→</Text>
              <Text style={styles.tradeExit}>${fmt(t.exit)}</Text>
              <Text style={[styles.tradePnl, { color: c(t.pnl) }]}>{signed(t.pnl, 3)}</Text>
              <Text style={[styles.tradePct, { color: c(t.pnl) }]}>{t.pnlPct >= 0 ? '+' : ''}{t.pnlPct}%</Text>
            </View>
          ))}
        </View>
      )}

      {/* ── Empty state ── */}
      {snap.stats.total === 0 && snap.openPositions.length === 0 && (
        <View style={styles.empty}>
          <Text style={{ fontSize: 52, marginBottom: 14 }}>💹</Text>
          <Text style={styles.emptyTitle}>No Demo Trades Yet</Text>
          <Text style={styles.emptyBody}>
            Trades open automatically when signals fire.{'\n'}
            All 4 timeframes · All strategies active.{'\n'}
            $10 margin × 5x leverage per trade.
          </Text>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container:    { flex: 1, backgroundColor: COLORS.bg },
  header:       { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: SPACING.md, borderBottomWidth: 1, borderColor: COLORS.border },
  headerTitle:  { fontSize: 17, fontWeight: '800', color: COLORS.text },
  headerSub:    { fontSize: 11, color: COLORS.textMuted, marginTop: 2 },
  resetBtn:     { backgroundColor: COLORS.card, borderRadius: RADIUS.sm, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1, borderColor: COLORS.border },
  resetText:    { fontSize: 12, color: COLORS.loss, fontWeight: '600' },
  balGrid:      { flexDirection: 'row', padding: SPACING.sm, gap: SPACING.xs },
  bigCard:      { flex: 1.1, backgroundColor: COLORS.surface, borderRadius: RADIUS.lg, padding: SPACING.md, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  bigLabel:     { fontSize: 9, color: COLORS.textDim, letterSpacing: 1, textTransform: 'uppercase', marginBottom: 4 },
  bigVal:       { fontSize: 26, fontWeight: '900' },
  bigSub:       { fontSize: 11, fontWeight: '700', marginTop: 3 },
  smallCards:   { flex: 1, gap: SPACING.xs },
  smallCard:    { flex: 1, backgroundColor: COLORS.surface, borderRadius: RADIUS.md, paddingHorizontal: SPACING.sm, paddingVertical: 6, borderWidth: 1, borderColor: COLORS.border },
  smallLabel:   { fontSize: 9, color: COLORS.textDim, letterSpacing: 0.5 },
  smallVal:     { fontSize: 12, fontWeight: '700', marginTop: 1 },
  statsRow:     { flexDirection: 'row', marginHorizontal: SPACING.sm, marginBottom: SPACING.sm, backgroundColor: COLORS.surface, borderRadius: RADIUS.md, borderWidth: 1, borderColor: COLORS.border },
  statCell:     { flex: 1, alignItems: 'center', paddingVertical: SPACING.sm },
  statVal:      { fontSize: 14, fontWeight: '900' },
  statLabel:    { fontSize: 8, color: COLORS.textDim, marginTop: 1 },
  section:      { marginHorizontal: SPACING.sm, marginBottom: SPACING.md },
  sectionTitle: { fontSize: 11, fontWeight: '700', color: COLORS.textMuted, marginBottom: SPACING.sm, textTransform: 'uppercase', letterSpacing: 0.6 },
  posCard:      { backgroundColor: COLORS.surface, borderRadius: RADIUS.md, padding: SPACING.sm, borderLeftWidth: 3, borderWidth: 1, borderColor: COLORS.border, marginBottom: SPACING.xs },
  posTop:       { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  posTopLeft:   { flexDirection: 'row', alignItems: 'center', gap: 5 },
  posSymbol:    { fontSize: 14, fontWeight: '800', color: COLORS.text },
  posBadge:     { borderRadius: 4, paddingHorizontal: 5, paddingVertical: 2, borderWidth: 1 },
  posBadgeText: { fontSize: 10, fontWeight: '800' },
  posMeta:      { fontSize: 9, color: COLORS.textMuted },
  posTopRight:  { alignItems: 'flex-end' },
  posPnl:       { fontSize: 15, fontWeight: '900' },
  posPnlPct:    { fontSize: 10, marginTop: 1 },
  posPrices:    { flexDirection: 'row', marginBottom: 6 },
  priceCell:    { flex: 1, alignItems: 'center' },
  priceLbl:     { fontSize: 8, color: COLORS.textDim, letterSpacing: 0.3 },
  priceVal:     { fontSize: 10, fontWeight: '600', marginTop: 1 },
  progressBar:  { height: 4, backgroundColor: COLORS.border, borderRadius: 2, overflow: 'hidden', marginBottom: 3 },
  progressFill: { height: '100%', borderRadius: 2 },
  progressNote: { fontSize: 9, color: COLORS.textDim, marginBottom: 6 },
  closeBtn:     { backgroundColor: 'rgba(248,81,73,0.1)', borderRadius: 6, paddingVertical: 6, alignItems: 'center', borderWidth: 1, borderColor: 'rgba(248,81,73,0.3)' },
  closeBtnText: { fontSize: 11, color: COLORS.loss, fontWeight: '700' },
  tradeRow:     { flexDirection: 'row', alignItems: 'center', paddingVertical: 7, borderBottomWidth: 1, borderColor: COLORS.borderSubtle, gap: 4 },
  tradeSym:     { fontSize: 12, fontWeight: '700', color: COLORS.text, width: 44 },
  tradeSide:    { fontSize: 10, fontWeight: '700', width: 10 },
  tradeTF:      { fontSize: 9, color: COLORS.textDim, width: 24 },
  tradeEntry:   { fontSize: 10, color: COLORS.textSecond, flex: 1 },
  tradeArrow:   { fontSize: 9, color: COLORS.textDim },
  tradeExit:    { fontSize: 10, color: COLORS.text, flex: 1 },
  tradePnl:     { fontSize: 11, fontWeight: '800', width: 56, textAlign: 'right' },
  tradePct:     { fontSize: 9, width: 44, textAlign: 'right' },
  empty:        { alignItems: 'center', paddingTop: 50, paddingHorizontal: 24 },
  emptyTitle:   { fontSize: 18, fontWeight: '800', color: COLORS.text, marginBottom: 10 },
  emptyBody:    { fontSize: 13, color: COLORS.textMuted, textAlign: 'center', lineHeight: 22 },
});
