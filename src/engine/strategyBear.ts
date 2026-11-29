/**
 * strategyBear.ts — EMA Bear Pullback (SHORT signals)
 * Port of strategy_ema_pullback_bear.py
 */

import 'react-native-get-random-values';
import { v4 as uuidv4 } from 'uuid';
import type { Candle, Signal, SignalTier, Timeframe } from '../shared/types';
import { ema, rsi, atr, macd, adx as calcAdx } from './indicators';
import {
  isBearishEngulfing, isShootingStar, isEveningStar,
  isHangingMan, isBearishHarami, isThreeBlackCrows,
} from './patterns';
import { isMLApproved } from './mlScorer';

const MIN_RR           = 2.0;
const DEFAULT_RR       = 2.3;
const ATR_SL_MULT      = 1.5;
const TRAIL_ACTIVATE_R = 1.5;
const TRAIL_DISTANCE_R = 0.5;
const EMA20_SLOPE_MAX  = -0.005;   // must be declining
const EMA20_SLOPE_FLOOR = -0.03;   // not too steep (relaxed for 15m/30m)
const ALLOWED_TF: Set<Timeframe> = new Set(['15m', '30m', '4h', '6h']);

export function computeBearSignals(candles: Candle[], pair: string, timeframe: Timeframe, _btcBearish: boolean): Signal[] {
  if (!ALLOWED_TF.has(timeframe)) return [];
  // Allow ALL timeframes regardless of BTC direction — collect max data
  if (candles.length < 100) return [];

  const opens   = candles.map(c => c.open);
  const highs   = candles.map(c => c.high);
  const lows    = candles.map(c => c.low);
  const closes  = candles.map(c => c.close);
  const volumes = candles.map(c => c.volume);
  const i = candles.length - 1;

  const e7Arr   = ema(closes, 7);
  const e20Arr  = ema(closes, 20);
  const e21Arr  = ema(closes, 21);
  const e50Arr  = ema(closes, 50);
  const rsiArr  = rsi(closes, 14);
  const atrArr  = atr(highs, lows, closes, 14);
  const adxArr  = calcAdx(highs, lows, closes, 14);
  const { histogram: macdHist } = macd(closes);

  const e7 = e7Arr[i]; const e20 = e20Arr[i];
  const e21 = e21Arr[i]; const e50 = e50Arr[i];
  const curRsi = rsiArr[i]; const curAtr = atrArr[i];
  const curAdx = adxArr[i] ?? 0;
  const mh  = isNaN(macdHist[i])     ? 0 : macdHist[i];
  const mhP = isNaN(macdHist[i - 1]) ? 0 : macdHist[i - 1];

  if ([e20, e21, e50, curRsi, curAtr].some(isNaN)) return [];

  // ── GATE 1: EMA20 must be declining ──────────────────────────────────────
  if (i < 5 || isNaN(e20Arr[i - 5])) return [];
  const slope = (e20 - e20Arr[i - 5]) / e20Arr[i - 5];
  if (slope > EMA20_SLOPE_MAX || slope < EMA20_SLOPE_FLOOR) return [];

  // ── GATE 2: Full bear EMA stack ───────────────────────────────────────────
  if (!(!isNaN(e7) && e7 < e21 && e21 < e50)) return [];

  // ── GATE 3: RSI in bounce zone (42-58) ───────────────────────────────────
  if (curRsi < 42 || curRsi > 58) return [];

  // ── GATE 4: ADX > 20 ─────────────────────────────────────────────────────
  if (!isNaN(curAdx) && curAdx < 20) return [];

  const close = closes[i]; const high = highs[i];
  const macdNeg = mh < 0;
  const macdAcc = mh < mhP;

  // ── Touch detection ───────────────────────────────────────────────────────
  const touchedE21 = high >= e21 * 0.985 && close < e21;
  const touchedE50 = high >= e50 * 0.975 && close < e50;
  const bearCandle = close < opens[i];

  // ── Bearish patterns ──────────────────────────────────────────────────────
  const c = candles[i]; const p = candles[i - 1]; const p2 = candles[i - 2];
  const patterns: string[] = [];
  let patScore = 0;
  if (isBearishEngulfing(p, c))      { patterns.push('🔴 Bearish Engulfing'); patScore += 9; }
  if (isShootingStar(c))             { patterns.push('🔴 Shooting Star');     patScore += 8; }
  if (isEveningStar(p2, p, c))       { patterns.push('🌆 Evening Star');      patScore += 10; }
  if (isHangingMan(c))               { patterns.push('🔴 Hanging Man');       patScore += 7; }
  if (isBearishHarami(p, c))         { patterns.push('Bearish Harami');       patScore += 6; }
  if (isThreeBlackCrows(p2, p, c))   { patterns.push('🔴 Three Black Crows'); patScore += 10; }
  const hasPattern = patterns.length > 0;

  // RSI peaked and turning
  const rsiPeaked = i >= 2 &&
    !isNaN(rsiArr[i - 1]) && !isNaN(rsiArr[i - 2]) &&
    curRsi < rsiArr[i - 1] && rsiArr[i - 1] >= rsiArr[i - 2];

  // Two consecutive bear candles
  const twoBear = closes[i] < opens[i] && i > 0 && closes[i - 1] < opens[i - 1];

  // ── Setup detection ───────────────────────────────────────────────────────
  // S1: EMA21 touch + MACD neg + pattern + bear candle
  const s1 = touchedE21 && macdNeg && hasPattern && bearCandle;
  // S2: EMA50 touch + MACD accelerating
  const s2 = touchedE50 && macdAcc && !s1;
  // S3: RSI peaked + MACD neg + 2 bear candles
  const s3 = rsiPeaked && macdNeg && twoBear && !s1 && !s2;

  if (!s1 && !s2 && !s3) return [];

  // ── Risk management ───────────────────────────────────────────────────────
  const slDist = ATR_SL_MULT * curAtr;
  const slPct  = slDist / close;
  if (slPct < 0.003 || slPct > 0.05) return [];

  const sl = close + slDist;
  const recentLow = Math.min(...lows.slice(Math.max(0, i - 20), i));
  const rrByLow = recentLow < close * 0.97 ? (close - recentLow) / slDist : 0;
  const rrVal = rrByLow >= MIN_RR ? parseFloat(Math.min(rrByLow, 4.0).toFixed(2)) : DEFAULT_RR;
  const tp = close - rrVal * slDist;
  if (tp <= 0) return [];

  // ── Tier & confidence ─────────────────────────────────────────────────────
  let confScore = s1 ? 76 : s2 ? 74 : 64;
  if (macdAcc) confScore += 6;
  if (rsiPeaked) confScore += 6;
  if (hasPattern) confScore += Math.min(patScore, 15);
  if (rrVal >= 3.5) confScore += 8;
  else if (rrVal >= 3.0) confScore += 5;
  else if (rrVal >= 2.5) confScore += 3;
  if (timeframe === '6h') confScore += 8;
  else if (timeframe === '4h') confScore += 4;

  const confidence = Math.min(Math.round(confScore), 100);
  if (confidence < 70) return [];

  const tier: SignalTier = confidence >= 80 ? 'GOLDEN' : confidence >= 65 ? 'SILVER' : 'NORMAL';

  // ── Reasons ───────────────────────────────────────────────────────────────
  const reasons: string[] = [];
  const icon = tier === 'GOLDEN' ? '🏆' : tier === 'SILVER' ? '🥈' : '⚡';
  reasons.push(`${icon} SHORT — ${s1 ? 'EMA21 rejection' : s2 ? 'EMA50 rejection' : 'RSI peak turn'}`);
  reasons.push(`RSI ${curRsi.toFixed(0)} in bounce zone · ADX ${(curAdx || 0).toFixed(0)}`);
  patterns.slice(0, 2).forEach(p_ => reasons.push(p_));
  if (macdNeg) reasons.push('MACD negative — bear momentum');
  reasons.push(`R:R 1:${rrVal}`);
  reasons.push(`🐻 Bear stack | EMA slope ${(slope * 100).toFixed(2)}%`);

  const vol20 = volumes.slice(Math.max(0, i - 20), i).reduce((a, b) => a + b, 0) / 20;
  const volRatio = vol20 > 0 ? volumes[i] / vol20 : 1;
  const emaStack = `Bear 7<21<50 | slope ${(slope * 100).toFixed(2)}%`;

  const sig: Signal = {
    id: uuidv4(),
    pair, timeframe, type: 'SHORT', tier, confidence,
    entry:         parseFloat(close.toFixed(8)),
    stopLoss:      parseFloat(sl.toFixed(8)),
    takeProfit:    parseFloat(tp.toFixed(8)),
    riskReward:    rrVal,
    trailActivate: parseFloat((close - TRAIL_ACTIVATE_R * slDist).toFixed(8)),
    trailDistance: parseFloat((TRAIL_DISTANCE_R * slDist).toFixed(8)),
    reasons,
    indicators: {
      rsi: parseFloat(curRsi.toFixed(2)),
      rsi_4h: null, rsi_1d: null,
      adx: parseFloat((curAdx || 0).toFixed(1)),
      emaStack, macdCross: macdAcc && mh < 0,
      patterns, fvg: null,
      patternScore: patScore, fvgScore: 0, structScore: 0, mlScore: 0,
      setupType: s1 ? 'EMA21_TOUCH_REJECT' : s2 ? 'EMA50_TOUCH_REJECT' : 'RSI_PEAK_TURN',
      slope: parseFloat((slope * 100).toFixed(3)),
    },
    timestamp: Date.now(), candleTime: candles[i].time, status: 'PENDING',
  };

  const { approved, score } = isMLApproved(sig);
  sig.indicators.mlScore = score;
  if (!approved) return [];
  return [sig];
}
