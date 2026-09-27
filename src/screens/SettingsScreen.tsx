/**
 * SettingsScreen.tsx — App settings
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, ScrollView, StyleSheet, Switch,
  TouchableOpacity, TextInput, ActivityIndicator, Alert,
} from 'react-native';
import { getSettings, updateSettings, PROFITABLE_PAIRS } from '../engine/engineManager';
import type { UserSettings, Timeframe, SignalTier } from '../shared/types';
import { COLORS, FONTS } from '../shared/theme';

const ENGINE_TIMEFRAMES: Timeframe[] = ['15m', '30m', '4h', '6h'];
const TIER_OPTIONS: SignalTier[]     = ['GOLDEN', 'SILVER', 'NORMAL'];

export default function SettingsScreen() {
  const [settings,   setSettings]   = useState<UserSettings>(getSettings());
  const [pairFilter, setPairFilter] = useState('');
  const [saving,     setSaving]     = useState(false);
  const [saved,      setSaved]      = useState(false);

  const displayPairs = PROFITABLE_PAIRS.filter(p =>
    p.toLowerCase().includes(pairFilter.toLowerCase().replace('/', '').replace('usdt', ''))
    || pairFilter === ''
  );

  const togglePair = (pair: string) => {
    setSettings(prev => ({
      ...prev,
      activePairs: prev.activePairs.includes(pair)
        ? prev.activePairs.length > 1 ? prev.activePairs.filter(p => p !== pair) : prev.activePairs
        : [...prev.activePairs, pair],
    }));
  };

  const toggleTimeframe = (tf: Timeframe) => {
    setSettings(prev => ({
      ...prev,
      activeTimeframes: prev.activeTimeframes.includes(tf)
        ? prev.activeTimeframes.length > 1 ? prev.activeTimeframes.filter(t => t !== tf) : prev.activeTimeframes
        : [...prev.activeTimeframes, tf],
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    await updateSettings(settings);
    setSaving(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const handleSelectAll  = () => setSettings(p => ({ ...p, activePairs: [...PROFITABLE_PAIRS] }));
  const handleClearPairs = () => setSettings(p => ({ ...p, activePairs: PROFITABLE_PAIRS.slice(0, 1) }));

  const activePairs = settings.activePairs.length > 0
    ? settings.activePairs
    : PROFITABLE_PAIRS;

  return (
    <ScrollView style={s.container} showsVerticalScrollIndicator={false}>
      {/* Header */}
      <View style={s.header}>
        <Text style={s.headerTitle}>Settings</Text>
      </View>

      {/* Timeframes */}
      <Section title="⏱ Timeframes" subtitle="Engine supports 15m · 30m · 4h · 6h">
        <View style={s.chipRow}>
          {ENGINE_TIMEFRAMES.map(tf => {
            const active = settings.activeTimeframes.includes(tf);
            return (
              <TouchableOpacity
                key={tf}
                style={[s.chip, active && s.chipActive]}
                onPress={() => toggleTimeframe(tf)}
              >
                <Text style={[s.chipText, active && s.chipTextActive]}>{tf.toUpperCase()}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </Section>

      {/* Min Tier */}
      <Section title="🏆 Minimum Tier" subtitle="GOLDEN = 82% WR · SILVER = 54% · NORMAL = 33%">
        <View style={s.chipRow}>
          {TIER_OPTIONS.map(tier => {
            const active = settings.minTier === tier;
            const color  = tier === 'GOLDEN' ? '#FFD700' : tier === 'SILVER' ? '#C0C0C0' : COLORS.accent;
            return (
              <TouchableOpacity
                key={tier}
                style={[s.chip, active && { ...s.chipActive, borderColor: color }]}
                onPress={() => setSettings(p => ({ ...p, minTier: tier }))}
              >
                <Text style={[s.chipText, active && { color }]}>
                  {tier === 'GOLDEN' ? '🏆' : tier === 'SILVER' ? '🥈' : '⚡'} {tier}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <Text style={s.hint}>Recommended: GOLDEN only for best win rate</Text>
      </Section>

      {/* Confidence threshold */}
      <Section title="🎯 Min Confidence" subtitle={`Only show signals ≥ ${settings.confidenceThreshold}%`}>
        <View style={s.sliderRow}>
          {[60, 65, 70, 75, 80, 85, 90].map(v => {
            const active = settings.confidenceThreshold === v;
            return (
              <TouchableOpacity
                key={v}
                style={[s.chip, active && s.chipActive]}
                onPress={() => setSettings(p => ({ ...p, confidenceThreshold: v }))}
              >
                <Text style={[s.chipText, active && s.chipTextActive]}>{v}%</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </Section>

      {/* Notifications */}
      <Section title="🔔 Alerts">
        <View style={s.toggleRow}>
          <View>
            <Text style={s.toggleLabel}>Push Notifications</Text>
            <Text style={s.toggleSub}>Notify when new signal fires</Text>
          </View>
          <Switch
            value={settings.notificationsEnabled}
            onValueChange={v => setSettings(p => ({ ...p, notificationsEnabled: v }))}
            trackColor={{ false: COLORS.border, true: COLORS.accent }}
            thumbColor={settings.notificationsEnabled ? '#fff' : '#888'}
          />
        </View>
        <View style={[s.toggleRow, { marginTop: 8 }]}>
          <View>
            <Text style={s.toggleLabel}>Sound Alerts</Text>
            <Text style={s.toggleSub}>Play sound with notification</Text>
          </View>
          <Switch
            value={settings.soundEnabled}
            onValueChange={v => setSettings(p => ({ ...p, soundEnabled: v }))}
            trackColor={{ false: COLORS.border, true: COLORS.accent }}
            thumbColor={settings.soundEnabled ? '#fff' : '#888'}
          />
        </View>
      </Section>

      {/* Pairs */}
      <Section
        title="📈 Active Pairs"
        subtitle={`${activePairs.length}/${PROFITABLE_PAIRS.length} selected`}
        action={
          <View style={s.pairActions}>
            <TouchableOpacity style={s.smallBtn} onPress={handleSelectAll}>
              <Text style={s.smallBtnText}>All</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[s.smallBtn, s.smallBtnGhost]} onPress={handleClearPairs}>
              <Text style={[s.smallBtnText, { color: COLORS.textMuted }]}>Clear</Text>
            </TouchableOpacity>
          </View>
        }
      >
        <TextInput
          style={s.searchInput}
          placeholder="Search pairs… BTC, ETH, PEPE"
          placeholderTextColor={COLORS.textMuted}
          value={pairFilter}
          onChangeText={setPairFilter}
          autoCapitalize="none"
        />
        <View style={s.pairGrid}>
          {displayPairs.slice(0, 80).map(pair => {
            const active = activePairs.includes(pair);
            return (
              <TouchableOpacity
                key={pair}
                style={[s.pairChip, active && s.pairChipActive]}
                onPress={() => togglePair(pair)}
              >
                <Text style={[s.pairChipText, active && s.pairChipTextActive]}>
                  {pair.replace('USDT', '')}
                </Text>
              </TouchableOpacity>
            );
          })}
          {displayPairs.length > 80 && (
            <View style={s.pairChip}>
              <Text style={s.pairChipText}>+{displayPairs.length - 80} more</Text>
            </View>
          )}
        </View>
      </Section>

      {/* Summary */}
      <View style={s.summary}>
        <Text style={s.summaryText}>
          Monitoring{' '}
          <Text style={s.summaryHighlight}>{activePairs.length} pairs</Text>
          {' '}×{' '}
          <Text style={s.summaryHighlight}>{settings.activeTimeframes.length} timeframes</Text>
          {' '}= {activePairs.length * settings.activeTimeframes.length} streams
        </Text>
      </View>

      {/* Save button */}
      <TouchableOpacity
        style={[s.saveBtn, saved && s.saveBtnSuccess]}
        onPress={handleSave}
        disabled={saving}
      >
        {saving
          ? <ActivityIndicator color="#fff" />
          : <Text style={s.saveBtnText}>{saved ? '✓ Saved' : 'Save Settings'}</Text>
        }
      </TouchableOpacity>

      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

// ─── Section wrapper ──────────────────────────────────────────────────────────
function Section({ title, subtitle, children, action }: {
  title: string; subtitle?: string; children: React.ReactNode; action?: React.ReactNode;
}) {
  return (
    <View style={s.section}>
      <View style={s.sectionHeader}>
        <View>
          <Text style={s.sectionTitle}>{title}</Text>
          {subtitle && <Text style={s.sectionSub}>{subtitle}</Text>}
        </View>
        {action}
      </View>
      {children}
    </View>
  );
}

const s = StyleSheet.create({
  container:          { flex: 1, backgroundColor: COLORS.bg },
  header:             { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 12,
                        borderBottomWidth: 1, borderBottomColor: COLORS.border },
  headerTitle:        { ...FONTS.bold, fontSize: 22, color: COLORS.text },
  section:            { marginHorizontal: 12, marginTop: 16, backgroundColor: COLORS.surface,
                        borderRadius: 14, padding: 16, borderWidth: 1, borderColor: COLORS.border },
  sectionHeader:      { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 },
  sectionTitle:       { ...FONTS.bold, fontSize: 15, color: COLORS.text },
  sectionSub:         { ...FONTS.regular, fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  chipRow:            { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip:               { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20,
                        borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.bg },
  chipActive:         { borderColor: COLORS.accent, backgroundColor: 'rgba(88,166,255,0.12)' },
  chipText:           { ...FONTS.medium, fontSize: 13, color: COLORS.textMuted },
  chipTextActive:     { color: COLORS.accent },
  hint:               { ...FONTS.regular, fontSize: 11, color: COLORS.textMuted, marginTop: 8 },
  sliderRow:          { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  toggleRow:          { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  toggleLabel:        { ...FONTS.medium, fontSize: 14, color: COLORS.text },
  toggleSub:          { ...FONTS.regular, fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  pairActions:        { flexDirection: 'row', gap: 8 },
  smallBtn:           { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 8,
                        backgroundColor: COLORS.accent },
  smallBtnGhost:      { backgroundColor: 'transparent', borderWidth: 1, borderColor: COLORS.border },
  smallBtnText:       { ...FONTS.medium, fontSize: 12, color: '#fff' },
  searchInput:        { backgroundColor: COLORS.bg, borderWidth: 1, borderColor: COLORS.border,
                        borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8,
                        color: COLORS.text, fontSize: 13, marginBottom: 10 },
  pairGrid:           { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pairChip:           { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8,
                        borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.bg },
  pairChipActive:     { borderColor: COLORS.accent, backgroundColor: 'rgba(88,166,255,0.12)' },
  pairChipText:       { ...FONTS.medium, fontSize: 11, color: COLORS.textMuted },
  pairChipTextActive: { color: COLORS.accent },
  summary:            { margin: 12, padding: 14, backgroundColor: COLORS.surface,
                        borderRadius: 12, borderWidth: 1, borderColor: COLORS.border },
  summaryText:        { ...FONTS.regular, fontSize: 13, color: COLORS.textMuted, textAlign: 'center' },
  summaryHighlight:   { ...FONTS.bold, color: COLORS.accent },
  saveBtn:            { marginHorizontal: 12, marginTop: 8, backgroundColor: COLORS.accent,
                        borderRadius: 12, paddingVertical: 15, alignItems: 'center' },
  saveBtnSuccess:     { backgroundColor: COLORS.profit },
  saveBtnText:        { ...FONTS.bold, fontSize: 16, color: '#fff' },
});
