/**
 * strategyMTFShort.ts — Multi-Timeframe SHORT Strategy
 * Port of strategy_mtf_short.py
 *
 * Backtest: 83.7% WR with ML (873 signals, Oct-Nov)
 * Logic: 4h confirms bear trend → 1h bounces to EMA21 → SHORT entry
 */

import 'react-native-get-random-values';
import { v4 as uuidv4 } from 'uuid';
import type { Candle, Signal, SignalTier, Timeframe } from '../shared/types';
import { ema, rsi, atr, macd, adx as calcAdx } from './indicators';
import { isBearishEngulfing, isShootingStar } from './patterns';

// ── Helper: get Candle object at index ─────────────────────────────────────
function candleAt(opens: number[], highs: number[], lows: number[], closes: number[], i: number) {
  return { time: 0, open: opens[i], high: highs[i], low: lows[i], close: closes[i], volume: 0 };
}
import { isMLApproved } from './mlScorer';

const MIN_RR           = 2.0;
const ATR_SL_MULT      = 0.5;
const TRAIL_ACTIVATE_R = 1.5;
const TRAIL_DISTANCE_R = 0.5;

// 4h bear filter thresholds (backtest-tuned)
const BEAR_RSI_MAX       = 48;   // 4h RSI must be below 48
const BEAR_ADX_MIN       = 20;   // 4h ADX must be above 20
const BEAR_E21_MIN_DIST  = 0.03; // price at least 3% below 4h EMA21
const EMA21_TOUCH_1H     = 0.015;// 1h price within 1.5% of EMA21
const RSI_ENTRY_LO       = 48;
const RSI_ENTRY_HI       = 65;

const EXCLUDED = new Set([
  'RLUSDUSDT','USD1USDT','TUSDUSDT','USDPUSDT','FDUSDUSDT',
  'BUSDUSDT','USDCUSDT','DAIUSDT','EURUSDT','UUSDT',
]);

/**
 * MTF Short — needs both 1h and 4h candle stores.
 * Call this only on 1h timeframe candle closes.
 *
 * @param candles1h  Current 1h candle array
 * @param candles4h  Current 4h candle array for the same pair
 * @param pair       Symbol e.g. 'SOLUSDT'
 */
export function computeMTFShortSignals(
  candles1h: Candle[],
  candles4h: Candle[],
  pair: string,
): Signal[] {
  if (EXCLUDED.has(pair)) return [];
  if (candles1h.length < 60 || candles4h.length < 60) return [];

  // ── 4h indicators ──────────────────────────────────────────────────────────
  const cl4  = candles4h.map(c => c.close);
  const h4   = candles4h.map(c => c.high);
  const l4   = candles4h.map(c => c.low);
  const i4   = candles4h.length - 1;

  const e21_4a = ema(cl4, 21);
  const e20_4a = ema(cl4, 20);
  const rsi4a  = rsi(cl4, 14);
  const adx4a  = calcAdx(h4, l4, cl4, 14);
  const { histogram: mh4a } = macd(cl4);

  const e21_4  = e21_4a[i4];
  const r4     = rsi4a[i4];
  const adx4   = adx4a[i4] ?? 0;
  const mh4    = isNaN(mh4a[i4]) ? 0 : mh4a[i4];
  const cl4v   = cl4[i4];

  if ([e21_4, r4].some(isNaN)) return [];

  // ── GATE: 4h must be in BEAR trend ─────────────────────────────────────────
  const bear4h =
    cl4v < e21_4 * (1 - BEAR_E21_MIN_DIST) && // price ≥3% below EMA21
    r4 < BEAR_RSI_MAX &&                        // RSI < 48
    adx4 > BEAR_ADX_MIN &&                      // ADX trending
    mh4 < 0;                                    // MACD negative
  if (!bear4h) return [];

  // EMA20 slope for confidence scoring
  let slope4 = 0;
  if (i4 >= 5 && !isNaN(e20_4a[i4 - 5]) && e20_4a[i4 - 5] > 0) {
    slope4 = (e20_4a[i4] - e20_4a[i4 - 5]) / e20_4a[i4 - 5];
  }

  // ── 1h indicators ──────────────────────────────────────────────────────────
  const cl1  = candles1h.map(c => c.close);
  const h1   = candles1h.map(c => c.high);
  const l1   = candles1h.map(c => c.low);
  const v1   = candles1h.map(c => c.volume);
  const o1   = candles1h.map(c => c.open);
  const i1   = candles1h.length - 1;

  const e21_1a = ema(cl1, 21);
  const rsi1a  = rsi(cl1, 14);
  const atr1a  = atr(h1, l1, cl1, 14);
  const { histogram: mh1a } = macd(cl1);

  const e21_1  = e21_1a[i1];
  const r1     = rsi1a[i1];
  const curAtr = atr1a[i1];
  const mh1    = isNaN(mh1a[i1]) ? 0 : mh1a[i1];
  const mh1p   = isNaN(mh1a[i1 - 1]) ? mh1 : mh1a[i1 - 1];
  const cl1v   = cl1[i1];
  const h1v    = h1[i1];

  if ([e21_1, r1, curAtr].some(isNaN)) return [];
  if (cl1v <= 0 || curAtr / cl1v < 0.001) return [];

  // ── GATE: 1h entry conditions ───────────────────────────────────────────────
  const nearE21 = Math.abs(cl1v - e21_1) / e21_1 <= EMA21_TOUCH_1H;
  const rsiOk   = RSI_ENTRY_LO <= r1 && r1 <= RSI_ENTRY_HI;
  const macdDec = mh1 < mh1p;
  if (!nearE21 || !rsiOk || !macdDec) return [];

  // ── Score & reasons ─────────────────────────────────────────────────────────
  let score   = 68;
  const reasons: string[] = [];
  reasons.push(`🐻 4h bear: price below EMA21, RSI ${r4.toFixed(0)}, ADX ${adx4.toFixed(0)}`);
  reasons.push(`📉 4h MACD negative — bear momentum confirmed`);
  reasons.push(`🎯 1h price at EMA21 (RSI ${r1.toFixed(0)}) — SHORT entry`);
  reasons.push(`📊 1h MACD declining — momentum turning down`);

  if (slope4 < -0.005) { score += 7; reasons.push(`📉 4h EMA20 declining ${(slope4 * 100).toFixed(2)}%`); }
  if (r4 < 45)         { score += 5; reasons.push(`📉 4h RSI ${r4.toFixed(0)} — bearish`); }
  if (adx4 > 25)       { score += 5; reasons.push(`📊 ADX ${adx4.toFixed(0)} — strong trend`); }
  if (r1 >= 48 && r1 <= 56) { score += 6; reasons.push(`🎯 1h RSI ${r1.toFixed(0)} in optimal zone`); }

  // Volume
  const volAvg = v1.slice(Math.max(0, i1 - 20), i1).reduce((s, v) => s + v, 0) / 20;
  const volRatio = volAvg > 0 ? v1[i1] / volAvg : 1;
  if (volRatio >= 1.5) { score += 5; reasons.push(`📈 Volume ${volRatio.toFixed(1)}× avg`); }

  // Red candle
  if (cl1v < o1[i1]) { score += 4; reasons.push(`🔴 Red 1h candle — sellers appearing`); }

  // Bearish patterns
  const pats: string[] = [];
  const curC1h = candles1h[i1];
  const prevC1h = i1 > 0 ? candles1h[i1 - 1] : null;
  if (isShootingStar(curC1h))                              pats.push('🔴 Shooting Star');
  if (prevC1h && isBearishEngulfing(prevC1h, curC1h))     pats.push('🔴 Bearish Engulfing');
  if (pats.length) { score += 6; reasons.push(...pats); }

  // ── Risk management ──────────────────────────────────────────────────────────
  const sl     = h1v + ATR_SL_MULT * curAtr;
  const slDist = sl - cl1v;
  if (slDist <= 0 || slDist / cl1v > 0.06) return [];

  const slPct = slDist / cl1v;
  const recentLow  = Math.min(...l1.slice(Math.max(0, i1 - 20), i1 + 1));
  let tp: number, rr: number;
  if (recentLow < cl1v * 0.97) {
    const rrSwing = (cl1v - recentLow) / slDist;
    if (rrSwing >= MIN_RR) {
      tp = recentLow * 1.002;
      rr = Math.min(rrSwing, 5.0);
    } else {
      rr = 2.5; tp = cl1v - rr * slDist;
    }
  } else {
    rr = 2.5; tp = cl1v - rr * slDist;
  }
  if (tp <= 0 || rr < MIN_RR) return [];

  if (rr >= 4.0)     { score += 8; reasons.push(`🔥 R:R 1:${rr.toFixed(1)}`); }
  else if (rr >= 3.0){ score += 5; reasons.push(`💎 R:R 1:${rr.toFixed(1)}`); }
  else               { reasons.push(`✅ R:R 1:${rr.toFixed(1)}`); }

  let confidence = Math.min(score, 100);
  if (confidence >= 80 && confidence <= 84) confidence = 79;
  // Block ≥95 (backtest: WR collapses to 11-17%)
  if (confidence >= 95) confidence = 94;

  const tier: SignalTier = confidence >= 80 ? 'GOLDEN' : confidence >= 65 ? 'SILVER' : 'NORMAL';

  const sig: Signal = {
    id:            uuidv4(),
    pair,
    timeframe:     '1h',
    type:          'SHORT',
    tier,
    confidence,
    reasons,
    entry:         Math.round(cl1v * 1e8) / 1e8,
    stopLoss:      Math.round(sl * 1e8) / 1e8,
    takeProfit:    Math.round(tp * 1e8) / 1e8,
    riskReward:    Math.round(rr * 100) / 100,
    trailActivate: Math.round((cl1v - TRAIL_ACTIVATE_R * slDist) * 1e8) / 1e8,
    trailDistance: Math.round((TRAIL_DISTANCE_R * slDist) * 1e8) / 1e8,
    timestamp:     Date.now(),
    candleTime:    candles1h[i1].time,
    status:        'PENDING' as const,
    indicators: {
      rsi: r1,
      rsi4h: r4,
      emaStack: 'Bear',
      macdCross: mh1 < 0,
      adx: adx4,
      adxStrong: adx4 >= 25,
      btcAligned: true,
      btcMode: 'short',
      setupType: 'MTF_SHORT',
      volRatio,
      ema20Slope4h: slope4 * 100,
    } as any,
  };

  if (!isMLApproved(sig)) return [];
  return [sig];
}
