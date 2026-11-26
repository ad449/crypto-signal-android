/**
 * backgroundService.ts — Keeps engine alive when app is in background
 * Uses expo-background-fetch + expo-task-manager.
 * Fires push notifications for new signals.
 */

import * as BackgroundFetch from 'expo-background-fetch';
import * as TaskManager from 'expo-task-manager';
import * as Notifications from 'expo-notifications';
import { getEngineInstance } from './engineManager';
import { saveSignal } from '../db/database';
import type { Signal } from '../shared/types';

export const BG_TASK_NAME = 'CRYPTO_SIGNAL_ENGINE_BG';

// ── Notification setup ────────────────────────────────────────────────────────
export async function setupNotifications(): Promise<void> {
  await Notifications.setNotificationChannelAsync('signals', {
    name:        'Trading Signals',
    importance:  Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
    lightColor:  '#3fb950',
    sound:       'default',
  });

  await Notifications.setNotificationChannelAsync('engine', {
    name:       'Engine Status',
    importance: Notifications.AndroidImportance.LOW,
    sound:      null,
  });

  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge:  false,
    }),
  });
}

export async function requestNotificationPermission(): Promise<boolean> {
  const { status } = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowBadge: true, allowSound: true },
  });
  return status === 'granted';
}

// ── Signal notification ───────────────────────────────────────────────────────
export async function notifySignal(sig: Signal): Promise<void> {
  const isUrgent = sig.tier === 'GOLDEN' && sig.confidence >= 85;
  const dir      = sig.type === 'LONG' ? '📈 LONG' : '📉 SHORT';
  const pair     = sig.pair.replace('USDT', '/USDT');
  const fmt      = (n: number) => n >= 1000 ? n.toLocaleString('en-US',{maximumFractionDigits:2}) : n >= 1 ? n.toFixed(4) : n.toFixed(6);

  await Notifications.scheduleNotificationAsync({
    content: {
      title: isUrgent
        ? `🚨 ${dir} — ${pair} ${sig.confidence}% ${sig.tier}`
        : `${sig.tier === 'GOLDEN' ? '🏆' : sig.tier === 'SILVER' ? '🥈' : '⚡'} ${dir} ${pair} · ${sig.timeframe.toUpperCase()} · ${sig.confidence}%`,
      body: `Entry $${fmt(sig.entry)}  SL $${fmt(sig.stopLoss)}  TP $${fmt(sig.takeProfit)}  R:R ${sig.riskReward.toFixed(1)}x`,
      data: { signalId: sig.id, type: 'signal' },
      sound: 'default',
      color: sig.type === 'LONG' ? '#3fb950' : '#f85149',
      priority: isUrgent ? Notifications.AndroidNotificationPriority.MAX : Notifications.AndroidNotificationPriority.HIGH,
    },
    trigger: null,  // immediate
  });

  // Double notification for urgent
  if (isUrgent) {
    setTimeout(async () => {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: `🚨 DON'T MISS — ${dir} ${pair}`,
          body:  sig.reasons.slice(0, 2).join(' · '),
          data:  { signalId: sig.id, type: 'signal_repeat' },
          sound: 'default',
          priority: Notifications.AndroidNotificationPriority.MAX,
        },
        trigger: null,
      });
    }, 3000);
  }
}

export function notifyEngineStatus(status: string): void {
  Notifications.scheduleNotificationAsync({
    content: {
      title:    '📡 Crypto Signal Pro',
      body:     status,
      data:     { type: 'status' },
      priority: Notifications.AndroidNotificationPriority.LOW,
    },
    trigger: null,
  }).catch(() => {});
}

// ── Background Task ───────────────────────────────────────────────────────────
// Registered once at app start. Runs every 15 min even when app is closed.
TaskManager.defineTask(BG_TASK_NAME, async () => {
  console.log('[BG] Background task running…');
  try {
    const engine = getEngineInstance();
    if (!engine) {
      console.log('[BG] Engine not running — skipping');
      return BackgroundFetch.BackgroundFetchResult.NoData;
    }
    // Engine is already running — it handles WebSocket and signals
    // Background task just keeps JS alive so the WebSocket stays connected
    return BackgroundFetch.BackgroundFetchResult.NewData;
  } catch (e) {
    console.error('[BG] Task error:', e);
    return BackgroundFetch.BackgroundFetchResult.Failed;
  }
});

export async function registerBackgroundTask(): Promise<void> {
  try {
    await BackgroundFetch.registerTaskAsync(BG_TASK_NAME, {
      minimumInterval: 15 * 60,   // 15 minutes
      stopOnTerminate:  false,     // keep running after app close
      startOnBoot:      true,      // restart after phone reboot
    });
    console.log('[BG] Background task registered ✓');
  } catch (e) {
    console.warn('[BG] Could not register background task:', e);
  }
}

export async function unregisterBackgroundTask(): Promise<void> {
  try {
    await BackgroundFetch.unregisterTaskAsync(BG_TASK_NAME);
  } catch {}
}
