/**
 * engineManager.ts
 * Bridges the Python engine (Termux localhost:8732) to the React Native UI.
 * Handles: polling, notifications, caching, status updates.
 */

import notifee, { AndroidImportance, AndroidVisibility } from '@notifee/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  startPythonEngine, stopPythonEngine,
  type Signal, type EngineState,
} from './pythonEngine';

// ── State ─────────────────────────────────────────────────────────────────────
let _engineState:    EngineState = { online: false, bootstrapping: false, trend: 'unknown', btcReason: '', pairs: 0 };
let _signals:        Signal[]    = [];
let _channelCreated              = false;
let _notifiedIds     = new Set<string>();

// ── Listeners ─────────────────────────────────────────────────────────────────
type StatusListener  = (s: EngineState) => void;
type SignalsListener = (s: Signal[]) => void;
const _statusListeners:  StatusListener[]  = [];
const _signalsListeners: SignalsListener[] = [];

export function onEngineStatus(cb: StatusListener):  () => void {
  _statusListeners.push(cb);
  cb(_engineState);
  return () => { const i = _statusListeners.indexOf(cb); if (i>=0) _statusListeners.splice(i,1); };
}
export function onSignals(cb: SignalsListener): () => void {
  _signalsListeners.push(cb);
  cb(_signals);
  return () => { const i = _signalsListeners.indexOf(cb); if (i>=0) _signalsListeners.splice(i,1); };
}

export function getEngineState(): EngineState { return _engineState; }
export function getSignals():     Signal[]    { return _signals; }

// ── Notification channel ──────────────────────────────────────────────────────
async function ensureChannel(): Promise<void> {
  if (_channelCreated) return;
  await notifee.createChannel({
    id:         'signals',
    name:       'Trading Signals',
    importance: AndroidImportance.HIGH,
    visibility: AndroidVisibility.PUBLIC,
    vibration:  true,
    sound:      'default',
  });
  _channelCreated = true;
}

// ── Notify for new signal ─────────────────────────────────────────────────────
async function notifySignal(sig: Signal): Promise<void> {
  if (_notifiedIds.has(sig.id)) return;
  _notifiedIds.add(sig.id);
  await ensureChannel();

  const isUrgent = sig.tier === 'GOLDEN' && sig.confidence >= 85;
  const isHot    = sig.tier === 'GOLDEN' && sig.confidence >= 75;
  const dir      = sig.type === 'LONG' ? '📈 LONG' : '📉 SHORT';
  const pair     = sig.pair.replace('USDT', '/USDT');
  const fmt      = (n: number) => n >= 1000 ? n.toLocaleString('en-US', {maximumFractionDigits:2}) : n.toFixed(4);

  await notifee.displayNotification({
    id:    sig.id,
    title: isUrgent ? `🚨 URGENT ${dir} — ${pair} ${sig.confidence}%`
           : isHot  ? `🔥 ${dir} ${pair} — ${sig.confidence}% ${sig.tier}`
                    : `${dir} ${pair} · ${sig.timeframe} · ${sig.confidence}%`,
    body:  `Entry $${fmt(sig.entry)}  SL $${fmt(sig.stopLoss)}  TP $${fmt(sig.takeProfit)}  RR ${sig.riskReward.toFixed(1)}x`,
    android: {
      channelId:  'signals',
      importance: isUrgent ? AndroidImportance.HIGH : AndroidImportance.DEFAULT,
      pressAction: { id: 'default' },
      smallIcon:   'ic_notification',
      color:       sig.type === 'LONG' ? '#3fb950' : '#f85149',
    },
  });

  // Second notification for URGENT
  if (isUrgent) {
    setTimeout(() => {
      notifee.displayNotification({
        id:    `${sig.id}_2`,
        title: `🚨 DON'T MISS — ${dir} ${pair}`,
        body:  `${sig.tier} · ${sig.reasons?.slice(0,2).join(' · ') ?? ''}`,
        android: { channelId: 'signals', importance: AndroidImportance.HIGH, pressAction: { id: 'default' } },
      });
    }, 2500);
  }
}

// ── Handle signals from engine ────────────────────────────────────────────────
function handleSignals(signals: Signal[]): void {
  _signals = signals;
  _signalsListeners.forEach(cb => cb(signals));
  // Notify new signals
  signals.forEach(sig => notifySignal(sig));
}

// ── Handle status from engine ─────────────────────────────────────────────────
function handleStatus(state: EngineState): void {
  _engineState = state;
  _statusListeners.forEach(cb => cb(state));
}

// ── Public API ────────────────────────────────────────────────────────────────
export async function startEngine(): Promise<void> {
  await ensureChannel();
  startPythonEngine(handleSignals, handleStatus);
  console.log('[Manager] Python engine polling started');
}

export function stopEngine(): void {
  stopPythonEngine();
  console.log('[Manager] Engine stopped');
}
