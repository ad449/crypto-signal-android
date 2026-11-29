/**
 * engineManager.ts — Singleton engine manager
 * Bridges BinanceEngine ↔ UI + notifications + SQLite
 */

import { BinanceEngine, DEFAULT_PAIRS } from './websocket';
import { saveSignal, getRecentSignals, getPendingSignals, updateSignalOutcome } from '../db/database';
import { notifySignal, setupNotifications, requestNotificationPermission, registerBackgroundTask } from './backgroundService';
import { DemoTrader } from './demoTrader';
import type { Signal, EngineStatus, MarketPulse, NearSignalPair } from '../shared/types';
import type { DemoSnapshot } from './demoTrader';

// ── Singleton ─────────────────────────────────────────────────────────────────
let _engine: BinanceEngine | null = null;
let _status: EngineStatus = { connected: false, bootstrapped: false, pairs: 0, streams: 0, mode: 'SHORT', marketTrend: 'bearish', btcPrice: 0, lastUpdate: 0 };
let _signals: Signal[] = [];
const _notifiedIds = new Set<string>();

type StatusListener  = (s: EngineStatus) => void;
type SignalListener  = (s: Signal[])     => void;
const _statusListeners: StatusListener[] = [];
const _signalListeners: SignalListener[] = [];

// ── Exported getters ──────────────────────────────────────────────────────────
export function getEngineInstance():   BinanceEngine | null { return _engine; }
export function getEngineStatus():     EngineStatus         { return _status; }
export function getSignals():          Signal[]             { return _signals; }
export function getMarketPulse():      MarketPulse | null   { return _engine?.getMarketPulse() ?? null; }
export function getNearSignals(n = 5): NearSignalPair[]     { return _engine?.getNearSignals(n) ?? []; }

// ── Subscriptions ─────────────────────────────────────────────────────────────
export function onEngineStatus(cb: StatusListener): () => void {
  _statusListeners.push(cb);
  cb(_status);
  return () => { const i = _statusListeners.indexOf(cb); if (i >= 0) _statusListeners.splice(i, 1); };
}

export function onSignals(cb: SignalListener): () => void {
  _signalListeners.push(cb);
  cb(_signals);
  return () => { const i = _signalListeners.indexOf(cb); if (i >= 0) _signalListeners.splice(i, 1); };
}

// ── Start / Stop ──────────────────────────────────────────────────────────────
export async function startEngine(): Promise<void> {
  if (_engine) return;   // already running

  // Setup notifications
  await setupNotifications();
  await requestNotificationPermission();

  // Register background task (keeps engine alive when screen off)
  await registerBackgroundTask();

  _engine = new BinanceEngine(handleSignal, handleStatus);
  await _engine.start(DEFAULT_PAIRS);

  // Load demo account and start position checker
  await DemoTrader.load();
  DemoTrader.startChecker();
  console.log('[Manager] Engine + Demo trader started ✓');
}

export function stopEngine(): void {
  _engine?.stop();
  _engine = null;
  console.log('[Manager] Engine stopped');
}

// ── Signal handler ────────────────────────────────────────────────────────────
async function handleSignal(sig: Signal): Promise<void> {
  // Dedup
  if (_notifiedIds.has(sig.id)) return;
  _notifiedIds.add(sig.id);

  // Save to SQLite
  await saveSignal(sig).catch(e => console.warn('[Manager] Save signal failed:', e));

  // Auto demo trade — $200 paper account, $10 margin x 5x leverage
  const demoResult = DemoTrader.openPosition(sig);
  if (demoResult.success) {
    console.log(`[Manager] Demo trade opened: ${sig.type} ${sig.pair} ${sig.timeframe}`);
  }

  // Push notification
  await notifySignal(sig).catch(e => console.warn('[Manager] Notify failed:', e));

  // Update in-memory list (most recent first, max 100)
  _signals = [sig, ..._signals.filter(s => s.id !== sig.id)].slice(0, 100);
  _signalListeners.forEach(cb => cb(_signals));
}

// ── Status handler ────────────────────────────────────────────────────────────
function handleStatus(s: EngineStatus): void {
  _status = s;
  _statusListeners.forEach(cb => cb(s));
}

// ── Load signals from DB on startup ──────────────────────────────────────────
export async function loadSignalsFromDB(): Promise<Signal[]> {
  // getRecentSignals already imported as static
  const dbSignals = await getRecentSignals(100);
  _signals = dbSignals;
  _signalListeners.forEach(cb => cb(_signals));
  return dbSignals;
}

// ── Update signal outcome (trailing stop checker) ─────────────────────────────
export async function checkOutcomes(): Promise<void> {
  if (!_engine) return;
  // getPendingSignals, updateSignalOutcome already imported as static
  const pending = await getPendingSignals();

  for (const sig of pending) {
    const candles = _engine.getCandles(sig.pair, sig.timeframe);
    if (candles.length === 0) continue;
    const latestPrice = candles[candles.length - 1].close;
    const isLong = sig.type === 'LONG';

    // Check SL hit
    const slHit = isLong ? latestPrice <= sig.stopLoss : latestPrice >= sig.stopLoss;
    // Check TP hit
    const tpHit = isLong ? latestPrice >= sig.takeProfit : latestPrice <= sig.takeProfit;
    // Expired after 7 days
    const expired = Date.now() - sig.timestamp > 7 * 24 * 60 * 60 * 1000;

    if (tpHit) {
      const rr = parseFloat(sig.riskReward.toFixed(2));
      await updateSignalOutcome(sig.id, 'WIN', latestPrice, rr);
    } else if (slHit) {
      await updateSignalOutcome(sig.id, 'LOSS', latestPrice, -1.0);
    } else if (expired) {
      await updateSignalOutcome(sig.id, 'EXPIRED', latestPrice, 0);
    }
  }
}

// ── Demo Trading exports ──────────────────────────────────────────────────────
export function getDemoSnapshot(): DemoSnapshot { return DemoTrader.getSnapshot(); }
export function resetDemoAccount(): void { DemoTrader.reset(); }
export function closeDemoPosition(id: string, price: number): boolean {
  return DemoTrader.closePositionById(id, price, 'manual');
}
