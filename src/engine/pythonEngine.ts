/**
 * pythonEngine.ts
 * Connects the React Native app to the Python engine running in Termux.
 * All data comes from http://localhost:8732 — same engine as the PC extension.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

const ENGINE = 'http://127.0.0.1:8732';
const POLL_MS = 5000;   // poll every 5s

export interface Signal {
  id:           string;
  pair:         string;
  timeframe:    string;
  type:         'LONG' | 'SHORT';
  tier:         'GOLDEN' | 'SILVER' | 'NORMAL';
  confidence:   number;
  entry:        number;
  stopLoss:     number;
  takeProfit:   number;
  riskReward:   number;
  trailActivate?: number;
  trailDistance?: number;
  reasons:      string[];
  indicators:   {
    rsi:       number;
    rsi_4h?:   number;
    patterns?: string[];
    fvg?:      string;
    emaStack?: string;
  };
  timestamp:    number;
  status:       string;
}

export interface EngineHealth {
  status:           string;
  bootstrapping:    boolean;
  pairs_monitored:  number;
  market_trend:     string;
  btc_trend_reason: string;
  timeframes:       string[];
  timestamp:        number;
}

export interface LiveAccount {
  connected:      boolean;
  current_ip:     string;
  conn_error:     string;
  balance:        number;
  guard_running:  boolean;
  open_positions: Position[];
  trade_history:  Trade[];
  stats:          { wins: number; losses: number; total_pnl: number; win_rate: number };
}

export interface Position {
  symbol:      string;
  side:        'LONG' | 'SHORT';
  qty:         number;
  entry:       number;
  mark:        number;
  pnl:         number;
  leverage:    number;
  marginType:  string;
  sl:          number;
  tp:          number;
  trailAct:    number;
  guardActive: boolean;
}

export interface Trade {
  symbol: string;
  result: 'WIN' | 'LOSS';
  entry:  number;
  exit:   number;
  pnl:    number;
  time:   string;
}

export interface RsiPair {
  pair:         string;
  rsi_primary:  number;
  primary_tf:   string;
  zone:         string;
  eta_minutes:  number;
  dist_os:      number;
  rsi:          Record<string, number>;
}

export interface EngineState {
  online:       boolean;
  bootstrapping:boolean;
  trend:        string;
  btcReason:    string;
  pairs:        number;
}

// ── Callbacks ─────────────────────────────────────────────────────────────────
type SignalCb   = (signals: Signal[]) => void;
type StatusCb   = (state: EngineState) => void;

let _signalCb:  SignalCb | null = null;
let _statusCb:  StatusCb | null = null;
let _pollTimer: ReturnType<typeof setInterval> | null = null;
let _lastSignalIds = new Set<string>();

// ── Fetch helper ──────────────────────────────────────────────────────────────
async function apiFetch<T>(path: string, timeoutMs = 4000): Promise<T> {
  const ctrl = new AbortController();
  const t    = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(`${ENGINE}${path}`, { signal: ctrl.signal });
    clearTimeout(t);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json() as T;
  } catch (e) {
    clearTimeout(t);
    throw e;
  }
}

// ── Start polling ─────────────────────────────────────────────────────────────
export function startPythonEngine(
  onSignals: SignalCb,
  onStatus:  StatusCb,
): void {
  _signalCb = onSignals;
  _statusCb = onStatus;
  poll();
  _pollTimer = setInterval(poll, POLL_MS);
}

export function stopPythonEngine(): void {
  if (_pollTimer) clearInterval(_pollTimer);
  _pollTimer = null;
}

async function poll(): Promise<void> {
  try {
    // Health check
    const health = await apiFetch<EngineHealth>('/health', 3000);
    _statusCb?.({
      online:        health.status === 'ok',
      bootstrapping: health.bootstrapping,
      trend:         health.market_trend ?? 'unknown',
      btcReason:     health.btc_trend_reason ?? '',
      pairs:         health.pairs_monitored,
    });

    // Signals
    const data = await apiFetch<{ signals: Signal[] }>('/signals?limit=50', 4000);
    const pending = (data.signals ?? []).filter(s => s.status === 'PENDING');

    // Notify only NEW signals
    const newSigs = pending.filter(s => !_lastSignalIds.has(s.id));
    newSigs.forEach(s => _lastSignalIds.add(s.id));
    if (_lastSignalIds.size > 200) {
      const arr = Array.from(_lastSignalIds);
      _lastSignalIds = new Set(arr.slice(arr.length - 100));
    }

    _signalCb?.(pending);

    // Cache signals locally
    await AsyncStorage.setItem('cached_signals', JSON.stringify(pending));

    return;
  } catch {
    _statusCb?.({ online: false, bootstrapping: false, trend: 'unknown', btcReason: '', pairs: 0 });
    // Load cached signals when offline
    try {
      const cached = await AsyncStorage.getItem('cached_signals');
      if (cached) _signalCb?.(JSON.parse(cached));
    } catch { /* ignore */ }
  }
}

// ── One-shot fetches ──────────────────────────────────────────────────────────
export const fetchHealth      = () => apiFetch<EngineHealth>('/health');
export const fetchSignals     = () => apiFetch<{ signals: Signal[] }>('/signals?limit=50');
export const fetchLiveAccount = () => apiFetch<LiveAccount>('/live-account', 8000);
export const fetchRsiHeatmap  = () => apiFetch<{ pairs: RsiPair[]; avg_rsi: number; total_pairs: number; next_signal_eta_minutes: number | null }>('/rsi-heatmap', 6000);
export const fetchPerformance = () => apiFetch<any>('/performance');
