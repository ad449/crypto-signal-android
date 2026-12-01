/**
 * strategyVolumeSpike.ts — Volume Spike LONG (ppkr-style)
 * Port of strategy_volume_spike.py
 *
 * Backtest: 66.7% WR no ML (381 signals, 44 days)
 * Logic: 15m candle closes green>2.5% with volume>7x avg → LONG
 * NO ML filter — fires directly for fast alerts
 */

import 'react-native-get-random-values';
import { v4 as uuidv4 } from 'uuid';
import type { Candle, Signal, SignalTier, Timeframe } from '../shared/types';
import { ema, rsi as calcRsi, atr as calcAtr, macd } from './indicators';

const MIN_BODY_PCT   = 2.5;  // min % green body
const MIN_VOL_MULT   = 7.0;  // min volume × 20-bar avg
const MAX_BODY_PCT   = 30.0; // sanity cap
const TP_PCT         = 0.020;// 2.0% TP
const SL_PCT         = 0.015;// 1.5% SL
const ALERT_COOLDOWN = 900_000; // 15 min in ms
const VOL_LOOKBACK   = 20;

const EXCLUDED = new Set([
  'RLUSDUSDT','USD1USDT','TUSDUSDT','USDPUSDT','FDUSDUSDT',
  'BUSDUSDT','USDCUSDT','DAIUSDT','EURUSDT','UUSDT',
]);

// Internal cooldown: pair → last fire timestamp
const _lastFire = new Map<string, number>();

/**
 * Volume Spike LONG — fires on 15m timeframe only.
 * No ML filter — fires immediately for fast alerts.
 */
export function computeVolumeSpikeSignals(
  candles: Candle[],
  pair: string,
  timeframe: Timeframe,
): Signal[] {
  if (timeframe !== '15m') return [];
  if (EXCLUDED.has(pair)) return [];
  if (candles.length < VOL_LOOKBACK + 2) return [];

  const closes  = candles.map(c => c.close);
  const highs   = candles.map(c => c.high);
  const lows    = candles.map(c => c.low);
  const opens   = candles.map(c => c.open);
  const volumes = candles.map(c => c.volume);
  const i = candles.length - 1;

  const close  = closes[i];
  const open_  = opens[i];
  const vol    = volumes[i];

  if (close <= 0 || open_ <= 0 || vol <= 0) return [];

  // ── GATE 1: Green candle with body ≥ 2.5% ─────────────────────────────────
  const bodyPct = (close - open_) / open_ * 100;
  if (bodyPct < MIN_BODY_PCT || bodyPct > MAX_BODY_PCT) return [];

  // ── GATE 2: Volume ≥ 7× 20-bar rolling average ───────────────────────────
  const closedVols = volumes.slice(Math.max(0, i - VOL_LOOKBACK - 1), i);
  if (closedVols.length < 5) return [];
  const volAvg  = closedVols.reduce((s, v) => s + v, 0) / closedVols.length;
  if (volAvg <= 0) return [];
  const volMult = vol / volAvg;
  if (volMult < MIN_VOL_MULT) return [];

  // ── GATE 3: Cooldown — once per 15 min per pair ───────────────────────────
  const now     = Date.now();
  const lastFire = _lastFire.get(pair) ?? 0;
  if (now - lastFire < ALERT_COOLDOWN) return [];
  _lastFire.set(pair, now);

  // ── Score ─────────────────────────────────────────────────────────────────
  let score = 60;
  const reasons: string[] = [];

  reasons.push(`🚀 Volume Spike PUMP: ${pair} moved ${bodyPct.toFixed(1)}% with ${volMult.toFixed(1)}× volume`);
  reasons.push(`📈 Body ${bodyPct.toFixed(1)}% confirms real momentum`);
  reasons.push(`⚡ Volume ${volMult.toFixed(1)}× avg — institutional buying`);
  reasons.push(`✅ TP=${TP_PCT * 100}% / SL=${SL_PCT * 100}% | Backtest: 66.7% WR`);

  if (bodyPct >= 5)      { score += 15; }
  else if (bodyPct >= 3) { score += 8;  }
  if (volMult >= 10)     { score += 20; }
  else if (volMult >= 6) { score += 12; }
  else if (volMult >= 4) { score += 6;  }

  // MACD turning
  const { histogram: mhArr } = macd(closes);
  const mh  = isNaN(mhArr[i]) ? 0 : mhArr[i];
  const mhP = isNaN(mhArr[i - 1]) ? mh : mhArr[i - 1];
  if (mh > mhP) { score += 4; reasons.push(`📊 MACD rising`); }

  // ── Risk management ────────────────────────────────────────────────────────
  const entry = close;
  const sl    = entry * (1 - SL_PCT);
  const tp    = entry * (1 + TP_PCT);
  const rr    = TP_PCT / SL_PCT; // 1.33

  let confidence = Math.min(score, 95);
  const tier: SignalTier = confidence >= 80 ? 'GOLDEN' : 'SILVER';

  const TRAIL_ACTIVATE_R = 1.5;
  const TRAIL_DISTANCE_R = 0.4;
  const slDist = entry - sl;

  const sig: Signal = {
    id:            uuidv4(),
    pair,
    timeframe:     '15m',
    type:          'LONG',
    tier,
    confidence,
    reasons,
    entry:         Math.round(entry * 1e8) / 1e8,
    stopLoss:      Math.round(sl    * 1e8) / 1e8,
    takeProfit:    Math.round(tp    * 1e8) / 1e8,
    riskReward:    Math.round(rr * 100) / 100,
    trailActivate: Math.round((entry + TRAIL_ACTIVATE_R * slDist) * 1e8) / 1e8,
    trailDistance: Math.round((TRAIL_DISTANCE_R * slDist) * 1e8) / 1e8,
    timestamp:     now,
    candleTime:    candles[i].time,
    status:        'PENDING' as const,
    indicators: {
      rsi: 0,
      emaStack: 'N/A',
      macdCross: mh > 0,
      btcAligned: true,
      btcMode: 'any',
      setupType: 'VOLUME_SPIKE_PUMP',
      bodyPct,
      volMult: Math.round(volMult * 10) / 10,
      mlScore: 0.75, // hardcoded — no ML, proven 66.7% WR
    } as any,
  };

  // No ML filter — fires directly
  return [sig];
}

/** Clear all cooldowns — call on engine restart */
export function clearVolumeSpikerCooldowns(): void {
  _lastFire.clear();
}
