import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Switch, TouchableOpacity, ScrollView, Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { clearCandleCache } from '../db/database';
import { stopEngine, startEngine, getEngineStatus } from '../engine/engineManager';
import type { AppSettings } from '../shared/types';
import { DEFAULT_SETTINGS } from '../shared/types';
import { COLORS, SPACING, RADIUS } from '../shared/theme';

const SETTINGS_KEY = 'app_settings_v1';

function Row({ label, sub, right }: { label: string; sub?: string; right: React.ReactNode }) {
  return (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowLabel}>{label}</Text>
        {sub && <Text style={styles.rowSub}>{sub}</Text>}
      </View>
      {right}
    </View>
  );
}

export default function SettingsScreen() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const status = getEngineStatus();

  useEffect(() => {
    AsyncStorage.getItem(SETTINGS_KEY).then(v => {
      if (v) setSettings({ ...DEFAULT_SETTINGS, ...JSON.parse(v) });
    });
  }, []);

  const save = async (patch: Partial<AppSettings>) => {
    const updated = { ...settings, ...patch };
    setSettings(updated);
    await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(updated));
  };

  const handleClearCache = () => {
    Alert.alert('Clear Candle Cache', 'This will delete all cached candle data. The app will re-fetch everything from Binance on next start. Continue?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear', style: 'destructive', onPress: async () => { await clearCandleCache(); Alert.alert('Done', 'Cache cleared.'); } },
    ]);
  };

  const handleRestartEngine = () => {
    Alert.alert('Restart Engine', 'Stop and restart the signal engine?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Restart', onPress: async () => { stopEngine(); await new Promise(r => setTimeout(r, 1000)); await startEngine(); Alert.alert('Done', 'Engine restarted.'); } },
    ]);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 100 }}>

      {/* Engine status */}
      <View style={styles.statusCard}>
        <View style={[styles.statusDot, { backgroundColor: status.connected && status.bootstrapped ? COLORS.profit : COLORS.loss }]} />
        <View>
          <Text style={styles.statusTitle}>Signal Engine</Text>
          <Text style={styles.statusSub}>
            {status.bootstrapped ? `${status.pairs} pairs · ${status.streams} streams · ${status.mode} mode` : 'Starting up…'}
          </Text>
        </View>
      </View>

      {/* Signal settings */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Signal Settings</Text>

        <Row label="Notifications" sub="Alert when signal fires"
          right={<Switch value={settings.enableNotifications} onValueChange={v => save({ enableNotifications: v })}
            thumbColor={settings.enableNotifications ? COLORS.profit : COLORS.textDim}
            trackColor={{ false: COLORS.border, true: COLORS.profit + '60' }} />} />

        <Row label="Sound Alerts" sub="Play sound with notification"
          right={<Switch value={settings.enableSound} onValueChange={v => save({ enableSound: v })}
            thumbColor={settings.enableSound ? COLORS.profit : COLORS.textDim}
            trackColor={{ false: COLORS.border, true: COLORS.profit + '60' }} />} />

        <Row label="LONG Signals" sub="Bull EMA Pullback strategy"
          right={<Switch value={settings.enableLong} onValueChange={v => save({ enableLong: v })}
            thumbColor={settings.enableLong ? COLORS.profit : COLORS.textDim}
            trackColor={{ false: COLORS.border, true: COLORS.profit + '60' }} />} />

        <Row label="SHORT Signals" sub="Bear EMA Pullback strategy"
          right={<Switch value={settings.enableShort} onValueChange={v => save({ enableShort: v })}
            thumbColor={settings.enableShort ? COLORS.loss : COLORS.textDim}
            trackColor={{ false: COLORS.border, true: COLORS.loss + '60' }} />} />
      </View>

      {/* Confidence threshold */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Confidence Threshold</Text>
        <Row label="Min Confidence" sub="Signals below this are blocked"
          right={
            <View style={styles.threshRow}>
              {[65, 70, 75, 80, 85].map(v => (
                <TouchableOpacity key={v} style={[styles.threshBtn, settings.confidenceThreshold === v && styles.threshBtnActive]} onPress={() => save({ confidenceThreshold: v })}>
                  <Text style={[styles.threshText, settings.confidenceThreshold === v && styles.threshTextActive]}>{v}%</Text>
                </TouchableOpacity>
              ))}
            </View>
          } />
        <Text style={styles.threshNote}>Recommended: 70%. Lower = more signals, less accurate. Higher = fewer signals, more precise.</Text>
      </View>

      {/* Info */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Engine Info</Text>
        <Row label="Strategies"      sub="EMA Bear + Bull Pullback"             right={<Text style={styles.infoVal}>4h + 6h</Text>} />
        <Row label="ML Threshold"    sub="Weighted feature scorer"              right={<Text style={styles.infoVal}>0.60</Text>} />
        <Row label="Pairs Monitored" sub="Top liquid USDT futures"              right={<Text style={styles.infoVal}>{status.pairs || '—'}</Text>} />
        <Row label="Candle Streams"  sub="Loaded in RAM"                        right={<Text style={styles.infoVal}>{status.streams || '—'}</Text>} />
        <Row label="Background Scan" sub="Every 15 min even when screen off"    right={<Text style={[styles.infoVal,{color:COLORS.profit}]}>✓ On</Text>} />
      </View>

      {/* Actions */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Actions</Text>
        <TouchableOpacity style={styles.actionBtn} onPress={handleRestartEngine}>
          <Text style={styles.actionText}>🔄  Restart Engine</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.actionBtn, styles.dangerBtn]} onPress={handleClearCache}>
          <Text style={[styles.actionText, { color: COLORS.loss }]}>🗑️  Clear Candle Cache</Text>
        </TouchableOpacity>
      </View>

      <Text style={styles.footer}>Crypto Signal Pro v1.0 · By AD Veeha · Pakistan</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container:     { flex: 1, backgroundColor: COLORS.bg },
  statusCard:    { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, margin: SPACING.md, backgroundColor: COLORS.surface, borderRadius: RADIUS.lg, padding: SPACING.md, borderWidth: 1, borderColor: COLORS.border },
  statusDot:     { width: 12, height: 12, borderRadius: 6 },
  statusTitle:   { fontSize: 14, fontWeight: '700', color: COLORS.text },
  statusSub:     { fontSize: 11, color: COLORS.textMuted, marginTop: 2 },
  section:       { marginHorizontal: SPACING.md, marginBottom: SPACING.md, backgroundColor: COLORS.surface, borderRadius: RADIUS.lg, borderWidth: 1, borderColor: COLORS.border, overflow: 'hidden' },
  sectionTitle:  { fontSize: 11, color: COLORS.textMuted, textTransform: 'uppercase', letterSpacing: 0.6, fontWeight: '600', padding: SPACING.md, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: COLORS.borderSubtle },
  row:           { flexDirection: 'row', alignItems: 'center', padding: SPACING.md, borderBottomWidth: 1, borderBottomColor: COLORS.borderSubtle },
  rowLabel:      { fontSize: 14, color: COLORS.text, fontWeight: '500' },
  rowSub:        { fontSize: 11, color: COLORS.textMuted, marginTop: 1 },
  infoVal:       { fontSize: 13, color: COLORS.textSecond, fontWeight: '600' },
  threshRow:     { flexDirection: 'row', gap: 4 },
  threshBtn:     { borderRadius: RADIUS.sm, paddingHorizontal: 7, paddingVertical: 4, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.card },
  threshBtnActive:{ backgroundColor: COLORS.accent + '20', borderColor: COLORS.accent },
  threshText:    { fontSize: 11, color: COLORS.textMuted, fontWeight: '600' },
  threshTextActive:{ color: COLORS.accent },
  threshNote:    { fontSize: 11, color: COLORS.textDim, padding: SPACING.md, paddingTop: 4, lineHeight: 16 },
  actionBtn:     { padding: SPACING.md, borderBottomWidth: 1, borderBottomColor: COLORS.borderSubtle },
  dangerBtn:     { borderBottomWidth: 0 },
  actionText:    { fontSize: 14, color: COLORS.text },
  footer:        { textAlign: 'center', color: COLORS.textDim, fontSize: 11, padding: SPACING.lg },
});
