/**
 * strategy.ts — RSI Confluence Strategy (port of strategy_rsi_confluence.py)
 *
 * Exact same logic, thresholds and parameters as the Python engine:
 *   RSI_LOOKBACK=3, SWING_LOOKBACK=14, MIN_RR=2.3
 *   RSI_OS=33, RSI_STRONG_OS=30, RSI_EXTREME_OS=25
 *   TRAIL_ACTIVATE_R=0.8, TRAIL_DISTANCE_R=0.5
 */

import 'react-native-get-random-values';
import { v4 as uuidv4 } from 'uuid';
import type { Candle, Signal, SignalTier } from '../shared/types';
import { ema, rsi, atr, macd, obv, sampledRsi, sampledEma } from './indicators';
import {
  isHammer, isInvertedHammer, isDragonFlyDoji, isDoji,
  isBullishMarubozu, isBullishEngulfing, isBullishHarami,
  isBullishPinBar, isTweezerBottom, isPiercingLine,
  isMorningStar, isThreeWhiteSoldiers,
  findDoubleBottom, findFVG, detectSR,
} from './patterns';

// ── Parameters (must match Python engine exactly) ──────────────────────────────
const MIN_RR           = 2.3;
const TRAIL_ACTIVATE_R = 0.8;
const TRAIL_DISTANCE_R = 0.5;

const RSI_EXTREME_OS   = 25;
const RSI_STRONG_OS    = 30;
const RSI_OS           = 33;

const RSI_LOOKBACK     = 3;
const SWING_LOOKBACK   = 14;
const ATR_MIN_PCT      = 0.002;
const FVG_LOOKBACK     = 30;
const FVG_MIN_SIZE_ATR = 0.3;
const SR_LOOKBACK      = 80;
const DB_LOOKBACK      = 40;

// Pairs that need stricter RSI (historically poor on NORMAL zone)
const STRICT_RSI_PAIRS = new Set([
  'DOGEUSDT','LINKUSDT','FLOKIUSDT','SHIBUSDT',
]);

// TF → HTF step mapping (same as Python)
const TF_STEPS: Record<string, {h4: number; d1: number}> = {
  '15m': { h4: 16, d1: 96  },
  '30m': { h4: 8,  d1: 48  },
  '4h':  { h4: 1,  d1: 6   },
  '6h':  { h4: 1,  d1: 4   },
};

export function computeSignals(candles: Candle[], pair: string, timeframe: string): Signal[] {
  if (candles.length < 220) return [];

  const opens   = candles.map(c => c.open);
  const highs   = candles.map(c => c.high);
  const lows    = candles.map(c => c.low);
  const closes  = candles.map(c => c.close);
  const volumes = candles.map(c => c.volume);

  // ── Indicators ─────────────────────────────────────────────────────────────
  const rsiArr   = rsi(closes, 14);
  const ema21Arr = ema(closes, 21);
  const ema50Arr = ema(closes, 50);
  const ema200Arr= ema(closes, 200);
  const atrArr   = atr(highs, lows, closes, 14);
  const { histogram: macdHist } = macd(closes);
  const obvArr   = obv(closes, volumes);
  const obvEmaArr= ema(obvArr, 10);

  const steps = TF_STEPS[timeframe] ?? { h4: 4, d1: 24 };
  const rsi4h  = sampledRsi(closes, steps.h4, 14);
  const rsi1d  = sampledRsi(closes, steps.d1, 14);
  const ema200_4h = sampledEma(closes, steps.h4, 200);

  const srLevels = detectSR(highs, lows, SR_LOOKBACK);

  const i = candles.length - 1;
  if (i < 10) return [];

  const curRsi  = rsiArr[i];
  const curAtr  = atrArr[i];
  const e200    = ema200Arr[i];

  if (isNaN(curRsi) || isNaN(curAtr) || isNaN(e200)) return [];

  const close  = closes[i];
  const open_  = opens[i];
  const high   = highs[i];
  const low    = lows[i];

  // Dead market guard
  if (close <= 0 || curAtr / close < ATR_MIN_PCT) return [];

  const e21  = isNaN(ema21Arr[i])  ? close : ema21Arr[i];
  const e50  = isNaN(ema50Arr[i])  ? close : ema50Arr[i];
  const r4h  = rsi4h[i];
  const r1d  = rsi1d[i];
  const e200_4hVal = isNaN(ema200_4h[i]) ? e200 : ema200_4h[i];

  const vol20   = volumes.slice(Math.max(0, i - 20), i).reduce((a,b) => a+b, 0) / Math.min(20, i);
  const volRatio= vol20 > 0 ? volumes[i] / vol20 : 1;

  const curHist  = isNaN(macdHist[i])     ? 0 : macdHist[i];
  const prevHist = i > 0 && !isNaN(macdHist[i-1]) ? macdHist[i-1] : 0;

  const obvBullish = !isNaN(obvEmaArr[i]) && obvArr[i] > obvEmaArr[i];

  const signals: Signal[] = [];

  // LONG ONLY (shorts disabled — market is bullish long-term)
  {
    // ── STEP 1: RSI extreme check ───────────────────────────────────────────
    let rsiExtremeRecent = false;
    const rsiWindow: number[] = [];
    for (let j = 0; j <= Math.min(RSI_LOOKBACK, i); j++) {
      const v = rsiArr[i - j];
      if (!isNaN(v)) { rsiWindow.push(v); if (v <= RSI_OS) rsiExtremeRecent = true; }
    }
    if (!rsiExtremeRecent) return signals;

    const minRsi = Math.min(...rsiWindow);
    let rsiTier: SignalTier =
      minRsi <= RSI_EXTREME_OS ? 'GOLDEN' :
      minRsi <= RSI_STRONG_OS  ? 'SILVER' : 'NORMAL';

    const htfOs = (!isNaN(r4h) && r4h <= RSI_OS + 5) ||
                  (!isNaN(r1d) && r1d <= RSI_OS + 8);

    // Strict RSI for poor-performing pairs
    if (STRICT_RSI_PAIRS.has(pair) && minRsi > RSI_STRONG_OS) return signals;

    // ── EMA200 trend filter (hard gate) ────────────────────────────────────
    if (!isNaN(e200) && e200 > 0) {
      if (close < e200 * 0.98) return signals;
      if (close < e200) {
        const lookback = Math.min(10, i);
        const e200prev = ema200Arr[i - lookback];
        if (!isNaN(e200prev) && e200 <= e200prev) return signals;
      }
      if (!isNaN(e200_4hVal) && close < e200_4hVal * 0.97) return signals;
    }

    // ── STEP 2: Reversal pattern detection ─────────────────────────────────
    const patternsFound: string[] = [];
    let patternScore = 0;

    const curr = candles[i];
    const prev = candles[i - 1];
    const prev2= candles[i - 2];

    if (isHammer(curr))                           { patternsFound.push('🔨 Hammer');               patternScore += 7; }
    if (isBullishEngulfing(prev, curr))            { patternsFound.push('🟢 Bullish Engulfing');    patternScore += 9; }
    if (isBullishHarami(prev, curr))               { patternsFound.push('Bullish Harami');          patternScore += 6; }
    if (isInvertedHammer(curr))                    { patternsFound.push('Inverted Hammer');         patternScore += 5; }
    if (isPiercingLine(prev, curr))                { patternsFound.push('Piercing Line');           patternScore += 7; }
    if (isDragonFlyDoji(curr))                     { patternsFound.push('Dragonfly Doji');          patternScore += 7; }
    if (isDoji(curr) && close > e50 * 0.99)        { patternsFound.push('Doji (indecision)');       patternScore += 4; }
    if (isBullishMarubozu(curr))                   { patternsFound.push('🟢 Bullish Marubozu');     patternScore += 8; }
    if (isMorningStar(prev2, prev, curr))          { patternsFound.push('🌅 Morning Star');         patternScore += 10;}
    if (isThreeWhiteSoldiers(prev2, prev, curr))   { patternsFound.push('⬆️ Three White Soldiers'); patternScore += 10;}
    if (isBullishPinBar(curr, curAtr))             { patternsFound.push('📍 Bullish Pin Bar');      patternScore += 8; }
    if (isTweezerBottom(prev, curr, curAtr))       { patternsFound.push('Tweezer Bottom');          patternScore += 6; }

    const db = findDoubleBottom(candles, i, DB_LOOKBACK);
    if (db) { patternsFound.push(`⛰️ Double Bottom (${db.depthPct}% depth)`); patternScore += 12; }

    if (patternsFound.length === 0) return signals;

    // ── STEP 3: FVG check ────────────────────────────────────────────────────
    const fvg = findFVG(candles, curAtr, i, 'bull', FVG_LOOKBACK, FVG_MIN_SIZE_ATR);
    let fvgScore = 0;
    let fvgLabel: string | null = null;
    if (fvg) {
      const atFvg = fvg.bot <= close && close <= fvg.top;
      const dist  = Math.abs(close - fvg.mid) / close;
      if (atFvg)         { fvgScore = 12; fvgLabel = `🔲 Price AT FVG (${fvg.type}, size=${(fvg.size/curAtr).toFixed(1)}×ATR)`; }
      else if (dist < 0.01)  { fvgScore = 8;  fvgLabel = `🔲 Near FVG (${(dist*100).toFixed(1)}% away)`; }
      else if (dist < 0.025) { fvgScore = 4;  fvgLabel = `FVG nearby (${(dist*100).toFixed(1)}% away)`; }
    }

    // ── STEP 4: Structure / confluence ───────────────────────────────────────
    let structureScore = 0;
    const structureLabels: string[] = [];

    const tol = curAtr * 0.8;
    if (Math.abs(low - e21)  <= tol) { structureScore += 5; structureLabels.push('At EMA21 support'); }
    else if (Math.abs(low - e50)  <= tol) { structureScore += 5; structureLabels.push('At EMA50 support'); }
    else if (Math.abs(low - e200) <= tol) { structureScore += 8; structureLabels.push('🏦 At EMA200 support'); }

    const nearSr = srLevels.find(l => Math.abs(close - l.price) / close < 0.012);
    if (nearSr) {
      const bonus = Math.min(nearSr.strength * 3, 9);
      structureScore += bonus;
      structureLabels.push(`At S/R $${nearSr.price.toFixed(4)} (str ${nearSr.strength})`);
    }

    const macdFlip = prevHist < 0 && curHist > 0;
    if (macdFlip)                         { structureScore += 7; structureLabels.push('MACD histogram flip ✓'); }
    else if (curHist > prevHist)          { structureScore += 3; structureLabels.push('MACD momentum turning'); }

    if (obvBullish)                       { structureScore += 4; structureLabels.push('OBV bullish ✓'); }

    if (volRatio >= 1.5)                  { structureScore += 5; structureLabels.push(`Volume ${volRatio.toFixed(1)}× avg 🔥`); }
    else if (volRatio >= 1.0)             { structureScore += 2; structureLabels.push(`Volume ${volRatio.toFixed(1)}× avg`); }

    if (htfOs)                            { structureScore += 5; structureLabels.push('HTF RSI confirms zone ✓'); }

    if (!isNaN(r1d) && r1d < 45)         { structureScore += 3; structureLabels.push(`Daily RSI ${r1d.toFixed(0)} (low)`); }

    // ── STEP 5: Risk management ───────────────────────────────────────────────
    const swingStart = Math.max(0, i - SWING_LOOKBACK);
    const swingLow   = Math.min(...lows.slice(swingStart, i + 1));
    const sl         = swingLow - curAtr * 0.15;
    const slDist     = Math.abs(close - sl);

    if (slDist <= 0 || slDist > curAtr * 4.0) return signals;

    // TP: next S/R if achieves MIN_RR, else 2.3× SL distance
    const srAbove = srLevels.find(l => l.price > close + slDist * 0.5);
    let tp: number;
    if (srAbove && Math.abs(srAbove.price - close) / slDist >= MIN_RR) {
      tp = srAbove.price;
    } else {
      tp = close + slDist * 2.3;
    }
    const rr = parseFloat((Math.abs(tp - close) / slDist).toFixed(2));
    if (rr < MIN_RR) return signals;

    // ── Tier upgrade ──────────────────────────────────────────────────────────
    const totalConfluence = patternScore + fvgScore + structureScore;
    let tier: SignalTier = rsiTier;
    if (rsiTier === 'NORMAL' && totalConfluence >= 25) tier = 'SILVER';
    if (rsiTier === 'SILVER' && totalConfluence >= 30) tier = 'GOLDEN';
    if (patternsFound.some(p => p.includes('Double')) && rsiTier !== 'NORMAL') tier = 'GOLDEN';

    // ── Confidence score ──────────────────────────────────────────────────────
    const base  = tier === 'GOLDEN' ? 70 : tier === 'SILVER' ? 60 : 50;
    let score   = base + Math.floor(patternScore / 2) + Math.floor(fvgScore / 2) + Math.floor(structureScore / 3);

    const reasons: string[] = [];
    const tierIcon = tier === 'GOLDEN' ? '🏆' : tier === 'SILVER' ? '🥈' : '⚡';
    reasons.push(`${tierIcon} BUY — RSI oversold (${minRsi.toFixed(0)})`);
    patternsFound.slice(0, 2).forEach(p => reasons.push(p));
    if (fvgLabel) reasons.push(fvgLabel);
    structureLabels.slice(0, 2).forEach(s => reasons.push(s));

    if (rr >= 4.0)       { score += 8; reasons.push(`🔥 Exceptional R:R 1:${rr}`); }
    else if (rr >= 3.0)  { score += 5; reasons.push(`💎 Strong R:R 1:${rr}`); }
    else if (rr >= 2.5)  { score += 3; reasons.push(`✅ Good R:R 1:${rr}`); }
    else                 { reasons.push(`R:R 1:${rr}`); }

    const confidence = Math.min(Math.round(score), 100);

    // EMA stack label
    const e7   = ema(closes, 7)[i];
    const e100 = ema(closes, 100)[i];
    let emaStack = 'Mixed';
    if (!isNaN(e7) && !isNaN(e21) && !isNaN(e50) && !isNaN(e100) && !isNaN(e200)) {
      if (e7>e21 && e21>e50 && e50>e100 && e100>e200) emaStack = 'Full Bull 7>21>50>100>200';
      else if (e7<e21 && e21<e50 && e50<e100 && e100<e200) emaStack = 'Full Bear 7<21<50<100<200';
      else if (e7>e21 && e21>e50) emaStack = 'Bull 7>21>50';
      else if (e7<e21 && e21<e50) emaStack = 'Bear 7<21<50';
    }

    signals.push({
      id:            uuidv4(),
      pair,
      timeframe:     timeframe as any,
      type:          'LONG',
      tier,
      confidence,
      entry:         parseFloat(close.toFixed(8)),
      stopLoss:      parseFloat(sl.toFixed(8)),
      takeProfit:    parseFloat(tp.toFixed(8)),
      riskReward:    rr,
      trailActivate: parseFloat((close + TRAIL_ACTIVATE_R * slDist).toFixed(8)),
      trailDistance: parseFloat((TRAIL_DISTANCE_R * slDist).toFixed(8)),
      reasons,
      indicators: {
        rsi:          parseFloat(curRsi.toFixed(2)),
        rsi_4h:       isNaN(r4h) ? null : parseFloat(r4h.toFixed(2)),
        rsi_1d:       isNaN(r1d) ? null : parseFloat(r1d.toFixed(2)),
        adx:          20,
        emaStack,
        macdCross:    macdFlip,
        patterns:     patternsFound,
        fvg:          fvgLabel,
        patternScore,
        fvgScore,
        structScore:  structureScore,
        mlScore:      0,
        setupType:    'RSI_REVERSAL',
        slope:        0,
      },
      timestamp:  Date.now(),
      candleTime: candles[i].time,
      status:     'PENDING',
    });
  }

  return signals;
}
