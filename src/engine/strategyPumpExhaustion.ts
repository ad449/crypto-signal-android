/**
 * strategyPumpExhaustion.ts — Pump Exhaustion SHORT
 * Port of strategy_pump_reversal.py
 *
 * Backtest: 87.9% WR with ML (61 signals, Oct-Nov)
 * Logic: coin pumped 30%+ in 24h → first red 4h candle body>3% → SHORT
 */

import 'react-native-get-random-values';
import { v4 as uuidv4 } from 'uuid';
import type { Candle, Signal, SignalTier, Timeframe } from '../shared/types';
import { rsi, atr, macd } from './indicators';
import { isShootingStar, isBearishEngulfing } from './patterns';
import { isMLApproved } from './mlScorer';

const MIN_RR      = 1.5;  // TP = 1.5×SL (backtest-tuned)
const PUMP_MIN    = 30;   // min 24h pump % (6×4h candles)
const RSI_MIN_PEAK = 65;  // RSI must have been ≥65 during pump
const RED_BODY_MIN = 0.03;// candle body ≥3%
const MAX_SL_PCT  = 0.15; // 15% max SL (pump candles are volatile)

const EXCLUDED = new Set([
  'RLUSDUSDT','USD1USDT','TUSDUSDT','USDPUSDT','FDUSDUSDT',
  'BUSDUSDT','USDCUSDT','DAIUSDT','EURUSDT','UUSDT',
  'BTCUSDT','ETHUSDT','BNBUSDT', // large-caps dump slowly
]);

/**
 * Pump Exhaustion SHORT — fires on 4h timeframe only.
 */
export function computePumpExhaustionSignals(
  candles: Candle[],
  pair: string,
  timeframe: Timeframe,
): Signal[] {
  if (timeframe !== '4h') return [];
  if (EXCLUDED.has(pair)) return [];
  if (candles.length < 50) return [];

  const closes = candles.map(c => c.close);
  const highs  = candles.map(c => c.high);
  const lows   = candles.map(c => c.low);
  const opens  = candles.map(c => c.open);
  const volumes= candles.map(c => c.volume);
  const i = candles.length - 1;

  const rsiArr = rsi(closes, 14);
  const atrArr = atr(highs, lows, closes, 14);
  const { histogram: macdH } = macd(closes);

  const curRsi = rsiArr[i];
  const curAtr = atrArr[i];
  const mh     = isNaN(macdH[i]) ? 0 : macdH[i];
  const mhP    = isNaN(macdH[i - 1]) ? mh : macdH[i - 1];
  const close  = closes[i];
  const open_  = opens[i];
  const high   = highs[i];

  if ([curRsi, curAtr].some(isNaN)) return [];
  if (close <= 0 || curAtr / close < 0.001) return [];

  // ── GATE 1: Current candle must be RED with body ≥3% ─────────────────────
  if (close >= open_) return [];
  const bodyPct = (open_ - close) / open_;
  if (bodyPct < RED_BODY_MIN || bodyPct > 0.30) return [];

  // ── GATE 2: Previous candle must have been GREEN ──────────────────────────
  if (i < 1 || closes[i - 1] <= opens[i - 1]) return [];

  // ── GATE 3: Check for 30%+ pump in last 24h (6 × 4h candles) ─────────────
  // AND RSI was ≥65 during the pump
  let pumpFound = false;
  let peakPump  = 0;
  let peakRsi   = 0;

  for (let lb = 1; lb <= Math.min(6, i); lb++) {
    const j     = i - lb;
    const ref   = j - 6;
    if (ref < 0) continue;
    if (closes[ref] <= 0) continue;
    const pumpPct = (closes[j] - closes[ref]) / closes[ref] * 100;
    const rsiJ    = isNaN(rsiArr[j]) ? 0 : rsiArr[j];
    if (pumpPct >= PUMP_MIN && rsiJ >= RSI_MIN_PEAK) {
      pumpFound = true;
      peakPump  = Math.max(peakPump, pumpPct);
      peakRsi   = Math.max(peakRsi, rsiJ);
    }
  }
  if (!pumpFound) return [];

  // ── Score ─────────────────────────────────────────────────────────────────
  let score = 65;
  const reasons: string[] = [];

  reasons.push(`🚀 ${pair} pumped ${peakPump.toFixed(0)}% in 24h — overextended`);
  reasons.push(`🔴 First big red 4h candle (${(bodyPct * 100).toFixed(1)}%) — top confirmed`);
  reasons.push(`✅ Previous candle was green — this IS the reversal`);

  if (peakPump >= 100) { score += 10; reasons.push(`🚨 Extreme pump ${peakPump.toFixed(0)}%`); }
  else if (peakPump >= 70) { score += 7; reasons.push(`🔥 Large pump ${peakPump.toFixed(0)}%`); }
  else if (peakPump >= 50) { score += 4; reasons.push(`📈 Strong pump ${peakPump.toFixed(0)}%`); }

  if (bodyPct >= 0.08) { score += 8; reasons.push(`🔴 Strong reversal body ${(bodyPct * 100).toFixed(1)}%`); }
  else if (bodyPct >= 0.05) { score += 5; }

  // RSI divergence: peak RSI lower than 3 candles ago despite higher price
  if (i >= 3 && !isNaN(rsiArr[i - 1]) && !isNaN(rsiArr[i - 3])) {
    const rsiDiv = rsiArr[i - 1] < rsiArr[i - 3] && closes[i - 1] > closes[i - 3];
    if (rsiDiv) { score += 8; reasons.push(`📉 RSI divergence — price up but RSI lower`); }
  }

  // Two red candles (extra confirmation)
  if (i >= 1 && closes[i - 1] < opens[i - 1]) {
    score += 5; reasons.push(`🔴🔴 Two consecutive red candles`);
  }

  // Volume spike on red candle
  const volAvg = volumes.slice(Math.max(0, i - 20), i).reduce((s, v) => s + v, 0) / 20;
  const volRatio = volAvg > 0 ? volumes[i] / volAvg : 1;
  if (volRatio >= 2.0)      { score += 7; reasons.push(`📈 Volume ${volRatio.toFixed(1)}× — distribution`); }
  else if (volRatio >= 1.3) { score += 3; reasons.push(`📈 Volume ${volRatio.toFixed(1)}×`); }

  // MACD
  if (mh < mhP && mh < 0) { score += 5; reasons.push(`📊 MACD declining`); }

  // Bearish patterns
  const curC = candles[i];
  const prevC = i > 0 ? candles[i - 1] : null;
  if (isShootingStar(curC))                        { score += 5; reasons.push(`🔴 Shooting Star`); }
  if (prevC && isBearishEngulfing(prevC, curC))    { score += 7; reasons.push(`🔴 Bearish Engulfing`); }

  if (peakRsi >= 90) { score += 6; reasons.push(`🚨 Peak RSI ${peakRsi.toFixed(0)} — extreme`); }
  else if (peakRsi >= 80) { score += 3; }

  // ── Risk management — SL = candle open + 0.2% ─────────────────────────────
  const sl     = open_ * 1.002;
  const slDist = sl - close;
  if (slDist <= 0) return [];
  const slPct = slDist / close;
  if (slPct < 0.008 || slPct > MAX_SL_PCT) return [];

  const rr = 1.5; // backtest-proven best RR
  const tp = close - rr * slDist;
  if (tp <= 0) return [];

  reasons.push(`🎯 TP = ${rr}R below entry ($${tp.toFixed(4)})`);

  let confidence = Math.min(score, 100);
  if (confidence >= 80 && confidence <= 84) confidence = 79;

  const tier: SignalTier = confidence >= 80 ? 'GOLDEN' : confidence >= 65 ? 'SILVER' : 'NORMAL';

  const TRAIL_ACTIVATE_R = 1.5;
  const TRAIL_DISTANCE_R = 0.5;

  const sig: Signal = {
    id:            uuidv4(),
    pair,
    timeframe:     '4h',
    type:          'SHORT',
    tier,
    confidence,
    reasons,
    entry:         Math.round(close * 1e8) / 1e8,
    stopLoss:      Math.round(sl    * 1e8) / 1e8,
    takeProfit:    Math.round(tp    * 1e8) / 1e8,
    riskReward:    rr,
    trailActivate: Math.round((close - TRAIL_ACTIVATE_R * slDist) * 1e8) / 1e8,
    trailDistance: Math.round((TRAIL_DISTANCE_R * slDist) * 1e8) / 1e8,
    timestamp:     Date.now(),
    candleTime:    candles[i].time,
    status:        'PENDING' as const,
    indicators: {
      rsi: curRsi,
      emaStack: 'N/A',
      macdCross: mh < 0,
      btcAligned: true,
      btcMode: 'any',
      setupType: 'PUMP_EXHAUSTION_SHORT',
      pumpPct24h: peakPump,
      bodyPct: bodyPct * 100,
      volRatio,
    } as any,
  };

  if (!isMLApproved(sig)) return [];
  return [sig];
}
