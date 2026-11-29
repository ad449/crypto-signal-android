/**
 * strategyBull.ts — EMA Bull Pullback + RSI Confluence (LONG signals)
 * Port of strategy_ema_pullback.py + strategy_rsi_confluence.py
 */

import 'react-native-get-random-values';
import { v4 as uuidv4 } from 'uuid';
import type { Candle, Signal, SignalTier, Timeframe } from '../shared/types';
import { ema, rsi, atr, macd, obv, adx as calcAdx, sampledRsi, sampledEma, bollingerBands } from './indicators';
import {
  isHammer, isBullishEngulfing, isBullishHarami, isBullishPinBar,
  isMorningStar, isThreeWhiteSoldiers, isTweezerBottom,
  isPiercingLine, isDragonFlyDoji, isDoji, isBullishMarubozu,
  findDoubleBottom, findFVG, detectSR,
} from './patterns';
import { isMLApproved } from './mlScorer';

const MIN_RR           = 2.3;
const TRAIL_ACTIVATE_R = 1.2;
const TRAIL_DISTANCE_R = 0.4;
const RSI_OS           = 33;
const RSI_STRONG_OS    = 30;
const RSI_EXTREME_OS   = 25;
const RSI_LOOKBACK     = 3;
const EMA20_SLOPE_MIN  = 0.003;   // must be rising for bull pullback (relaxed for 15m/30m)
const EMA20_SLOPE_MAX  = 0.03;    // not too steep
const ALLOWED_TF: Set<Timeframe> = new Set(['15m', '30m', '4h', '6h']);

const TF_STEPS: Record<string, { h4: number; d1: number }> = {
  '15m': { h4: 16, d1: 96  },
  '30m': { h4: 8,  d1: 48  },
  '4h':  { h4: 1,  d1: 6   },
  '6h':  { h4: 1,  d1: 4   },
};

export function computeBullSignals(candles: Candle[], pair: string, timeframe: Timeframe, _btcBullish: boolean): Signal[] {
  if (!ALLOWED_TF.has(timeframe)) return [];
  // Allow ALL timeframes regardless of BTC direction — collect max data
  if (candles.length < 220) return [];

  const opens   = candles.map(c => c.open);
  const highs   = candles.map(c => c.high);
  const lows    = candles.map(c => c.low);
  const closes  = candles.map(c => c.close);
  const volumes = candles.map(c => c.volume);
  const i = candles.length - 1;

  const e20Arr  = ema(closes, 20);
  const e21Arr  = ema(closes, 21);
  const e50Arr  = ema(closes, 50);
  const e200Arr = ema(closes, 200);
  const rsiArr  = rsi(closes, 14);
  const atrArr  = atr(highs, lows, closes, 14);
  const adxArr  = calcAdx(highs, lows, closes, 14);
  const { histogram: macdHist } = macd(closes);
  const obvArr  = obv(closes, volumes);
  const obvEma  = ema(obvArr, 10);
  const steps   = TF_STEPS[timeframe] ?? { h4: 4, d1: 24 };
  const rsi4h   = sampledRsi(closes, steps.h4, 14);
  const rsi1d   = sampledRsi(closes, steps.d1, 14);
  const e200_4h = sampledEma(closes, steps.h4, 200);
  const srLevels = detectSR(highs, lows, 80);

  const e20 = e20Arr[i]; const e21 = e21Arr[i];
  const e50 = e50Arr[i]; const e200 = e200Arr[i];
  const curRsi = rsiArr[i]; const curAtr = atrArr[i];
  const curAdx = adxArr[i] ?? 0;
  const mh  = isNaN(macdHist[i])     ? 0 : macdHist[i];
  const mhP = isNaN(macdHist[i - 1]) ? 0 : macdHist[i - 1];

  if ([e20, e21, e50, e200, curRsi, curAtr].some(isNaN)) return [];
  if (curAtr / closes[i] < 0.001) return [];

  // ── GATE 1: EMA20 must be RISING ─────────────────────────────────────────
  if (i < 5 || isNaN(e20Arr[i - 5])) return [];
  const slope = (e20 - e20Arr[i - 5]) / e20Arr[i - 5];
  if (slope < EMA20_SLOPE_MIN || slope > EMA20_SLOPE_MAX) return [];

  // ── GATE 2: Bull EMA stack ───────────────────────────────────────────────
  const e7 = ema(closes, 7)[i];
  if (isNaN(e7) || !(e7 > e21 && e21 < e50)) return [];

  // ── GATE 3: RSI in bounce zone ───────────────────────────────────────────
  let rsiExtreme = false;
  for (let j = 0; j <= Math.min(RSI_LOOKBACK, i); j++) {
    if (!isNaN(rsiArr[i - j]) && rsiArr[i - j] <= RSI_OS) rsiExtreme = true;
  }
  if (!rsiExtreme) return [];

  const minRsi = Math.min(...Array.from({ length: RSI_LOOKBACK + 1 }, (_, j) => rsiArr[i - j] ?? 100));

  // ── GATE 4: ADX > 20 ────────────────────────────────────────────────────
  if (!isNaN(curAdx) && curAdx < 20) return [];

  // ── EMA200 filter ────────────────────────────────────────────────────────
  if (!isNaN(e200) && closes[i] < e200 * 0.98) return [];

  const close = closes[i]; const high = highs[i]; const low = lows[i];

  // ── SETUP: price touched EMA21 from above (pullback into support) ─────────
  const touchedE21 = low <= e21 * 1.015 && close > e21 * 0.985;
  const touchedE50 = low <= e50 * 1.025 && close > e50 * 0.975;
  if (!touchedE21 && !touchedE50) return [];

  // ── Patterns ─────────────────────────────────────────────────────────────
  const c = candles[i]; const p = candles[i - 1]; const p2 = candles[i - 2];
  const patterns: string[] = [];
  let patScore = 0;
  if (isHammer(c))                    { patterns.push('🔨 Hammer');              patScore += 7; }
  if (isBullishEngulfing(p, c))       { patterns.push('🟢 Bullish Engulfing');   patScore += 9; }
  if (isBullishHarami(p, c))          { patterns.push('Bullish Harami');         patScore += 6; }
  if (isPiercingLine(p, c))           { patterns.push('Piercing Line');          patScore += 7; }
  if (isDragonFlyDoji(c))             { patterns.push('Dragonfly Doji');         patScore += 7; }
  if (isBullishMarubozu(c))           { patterns.push('🟢 Bullish Marubozu');    patScore += 8; }
  if (isMorningStar(p2, p, c))        { patterns.push('🌅 Morning Star');        patScore += 10; }
  if (isThreeWhiteSoldiers(p2, p, c)) { patterns.push('⬆️ Three White Soldiers'); patScore += 10; }
  if (isBullishPinBar(c, curAtr))     { patterns.push('📍 Bullish Pin Bar');     patScore += 8; }
  if (isTweezerBottom(p, c, curAtr))  { patterns.push('Tweezer Bottom');        patScore += 6; }
  const db = findDoubleBottom(candles, i, 40);
  if (db) { patterns.push(`⛰️ Double Bottom (${db.depthPct}%)`); patScore += 12; }
  if (patterns.length === 0) return [];

  // ── MACD ─────────────────────────────────────────────────────────────────
  const macdFlip = mhP < 0 && mh > 0;
  const macdRising = mh > mhP;

  // ── Structure score ───────────────────────────────────────────────────────
  let structScore = 0; const structLabels: string[] = [];
  const tol = curAtr * 0.8;
  if (Math.abs(low - e21) <= tol)  { structScore += 5; structLabels.push('At EMA21 support'); }
  else if (Math.abs(low - e50) <= tol) { structScore += 5; structLabels.push('At EMA50 support'); }
  if (macdFlip)   { structScore += 7; structLabels.push('MACD flip ✓'); }
  else if (macdRising) { structScore += 3; structLabels.push('MACD rising'); }
  if (!isNaN(curAdx) && curAdx >= 25) { structScore += 5; structLabels.push(`ADX ${curAdx.toFixed(0)} strong`); }
  const r4h = rsi4h[i];
  if (!isNaN(r4h) && r4h <= 38) { structScore += 5; structLabels.push('HTF RSI confirms'); }

  const vol20 = volumes.slice(Math.max(0, i - 20), i).reduce((a, b) => a + b, 0) / 20;
  const volRatio = vol20 > 0 ? volumes[i] / vol20 : 1;
  if (volRatio >= 1.5) { structScore += 5; structLabels.push(`Volume ${volRatio.toFixed(1)}× 🔥`); }

  // ── FVG ───────────────────────────────────────────────────────────────────
  const fvg = findFVG(candles, curAtr, i, 'bull', 30, 0.3);
  let fvgScore = 0; let fvgLabel: string | null = null;
  if (fvg) {
    const dist = Math.abs(close - fvg.mid) / close;
    if (fvg.bot <= close && close <= fvg.top) { fvgScore = 12; fvgLabel = `🔲 Price AT FVG`; }
    else if (dist < 0.01) { fvgScore = 8; fvgLabel = `🔲 Near FVG`; }
  }

  // ── Risk management ───────────────────────────────────────────────────────
  const swingLow = Math.min(...lows.slice(Math.max(0, i - 14), i + 1));
  const sl = swingLow - curAtr * 0.15;
  const slDist = Math.abs(close - sl);
  if (slDist <= 0 || slDist > curAtr * 4) return [];
  const srAbove = srLevels.find(l => l.price > close + slDist * 0.5);
  const tp = srAbove && Math.abs(srAbove.price - close) / slDist >= MIN_RR
    ? srAbove.price : close + slDist * 2.3;
  const rrVal = parseFloat((Math.abs(tp - close) / slDist).toFixed(2));
  if (rrVal < MIN_RR) return [];

  // ── Tier ─────────────────────────────────────────────────────────────────
  const rsiTier: SignalTier = minRsi <= RSI_EXTREME_OS ? 'GOLDEN' : minRsi <= RSI_STRONG_OS ? 'SILVER' : 'NORMAL';
  const totalConfl = patScore + fvgScore + structScore;
  let tier: SignalTier = rsiTier;
  if (tier === 'NORMAL' && totalConfl >= 25) tier = 'SILVER';
  if (tier === 'SILVER' && totalConfl >= 30) tier = 'GOLDEN';

  // ── Confidence ────────────────────────────────────────────────────────────
  const base = tier === 'GOLDEN' ? 70 : tier === 'SILVER' ? 60 : 50;
  let confScore = base + Math.floor(patScore / 2) + Math.floor(fvgScore / 2) + Math.floor(structScore / 3);
  if (rrVal >= 4) confScore += 8; else if (rrVal >= 3) confScore += 5; else if (rrVal >= 2.5) confScore += 3;
  const confidence = Math.min(Math.round(confScore), 100);

  if (confidence < 70) return [];

  // ── Build reasons ─────────────────────────────────────────────────────────
  const reasons: string[] = [];
  const icon = tier === 'GOLDEN' ? '🏆' : tier === 'SILVER' ? '🥈' : '⚡';
  reasons.push(`${icon} BUY — EMA21 pullback, RSI ${minRsi.toFixed(0)}`);
  patterns.slice(0, 2).forEach(p_ => reasons.push(p_));
  if (fvgLabel) reasons.push(fvgLabel);
  structLabels.slice(0, 2).forEach(l => reasons.push(l));
  reasons.push(`R:R 1:${rrVal}`);
  reasons.push(`🐂 Bull stack: slope +${(slope * 100).toFixed(2)}%`);

  // ── EMA stack label ───────────────────────────────────────────────────────
  const emaStack = e7 > e21 && e21 > e50 && e50 > e200 ? 'Full Bull 7>21>50>100>200' : 'Bull 7>21>50';

  const sig: Signal = {
    id: uuidv4(),
    pair, timeframe, type: 'LONG', tier, confidence,
    entry:         parseFloat(close.toFixed(8)),
    stopLoss:      parseFloat(sl.toFixed(8)),
    takeProfit:    parseFloat(tp.toFixed(8)),
    riskReward:    rrVal,
    trailActivate: parseFloat((close + TRAIL_ACTIVATE_R * slDist).toFixed(8)),
    trailDistance: parseFloat((TRAIL_DISTANCE_R * slDist).toFixed(8)),
    reasons,
    indicators: {
      rsi: parseFloat(curRsi.toFixed(2)),
      rsi_4h: isNaN(rsi4h[i]) ? null : parseFloat(rsi4h[i].toFixed(2)),
      rsi_1d: isNaN(rsi1d[i]) ? null : parseFloat(rsi1d[i].toFixed(2)),
      adx:    parseFloat((curAdx || 0).toFixed(1)),
      emaStack, macdCross: macdFlip, patterns, fvg: fvgLabel,
      patternScore: patScore, fvgScore, structScore, mlScore: 0,
      setupType: touchedE21 ? 'EMA21_PULLBACK' : 'EMA50_PULLBACK',
      slope: parseFloat((slope * 100).toFixed(3)),
    },
    timestamp: Date.now(), candleTime: candles[i].time, status: 'PENDING',
  };

  // ── ML gate ───────────────────────────────────────────────────────────────
  const { approved, score } = isMLApproved(sig);
  sig.indicators.mlScore = score;
  if (!approved) return [];

  return [sig];
}
