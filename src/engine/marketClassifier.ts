/**
 * marketClassifier.ts — 5-regime market classifier
 * Port of market_classifier.py
 */

import type { Candle, MarketPulse, MarketRegime } from '../shared/types';
import { ema, rsi, macd, adx as calcAdx } from './indicators';

const REGIMES: Record<MarketRegime, { label: string; emoji: string; color: string; bias: 'LONG'|'SHORT'|'NEUTRAL'; meaning: string }> = {
  TRENDING_BULL: { label:'Trending Bull',   emoji:'🚀', color:'#3fb950', bias:'LONG',    meaning:'Strong uptrend — EMA Pullback LONGs active, buy dips to EMA21.' },
  RECOVERING:    { label:'Recovering',      emoji:'📈', color:'#56d364', bias:'LONG',    meaning:'Market recovering from downtrend — cautious longs on confirmation.' },
  RANGING:       { label:'Ranging',         emoji:'↔️', color:'#d29922', bias:'NEUTRAL', meaning:'No clear trend — reduce size, avoid chasing breakouts.' },
  WEAKENING:     { label:'Weakening',       emoji:'⚠️', color:'#e88c2a', bias:'NEUTRAL', meaning:'Bull trend losing strength — tighten stops, avoid new longs.' },
  TRENDING_BEAR: { label:'Trending Bear',   emoji:'🐻', color:'#f85149', bias:'SHORT',   meaning:'Strong downtrend — engine in SHORT mode, fade bounces to EMA.' },
  UNKNOWN:       { label:'Unknown',         emoji:'❓', color:'#8b949e', bias:'NEUTRAL', meaning:'Market regime undetermined — wait for clearer signal.' },
};

let _cache: { result: MarketPulse | null; at: number } = { result: null, at: 0 };
const CACHE_TTL = 30 * 60 * 1000; // 30 min

export function classifyMarket(
  btcCandles4h: Candle[],
  btcCandles1d: Candle[],
  bullish: boolean,
): MarketPulse {
  const now = Date.now();
  if (_cache.result && (now - _cache.at) < CACHE_TTL) return _cache.result;

  const result = _compute(btcCandles4h, btcCandles1d, bullish);
  _cache = { result, at: now };
  return result;
}

export function invalidateCache(): void { _cache.at = 0; }

function _compute(c4h: Candle[], c1d: Candle[], bullish: boolean): MarketPulse {
  const scores: Record<MarketRegime, number> = {
    TRENDING_BULL: 0, RECOVERING: 0, RANGING: 0,
    WEAKENING: 0,     TRENDING_BEAR: 0, UNKNOWN: 0,
  };

  let rsi4h = 50, adxVal = 20, macdHist = 0, volRatio = 1;
  let pctVsEma20 = 0, pctVsEma50 = 0, ema200Slope = 0;
  const btcPrice = c4h.length > 0 ? c4h[c4h.length - 1].close : 0;

  if (c4h.length >= 60) {
    const closes = c4h.map(c => c.close);
    const highs  = c4h.map(c => c.high);
    const lows   = c4h.map(c => c.low);
    const vols   = c4h.map(c => c.volume);
    const i = c4h.length - 1;

    const rsiArr = rsi(closes, 14);
    rsi4h = isNaN(rsiArr[i]) ? 50 : rsiArr[i];

    const e20 = ema(closes, 20)[i];
    const e50 = ema(closes, 50)[i];
    const adxArr = calcAdx(highs, lows, closes, 14);
    adxVal = isNaN(adxArr[i]) ? 20 : adxArr[i];

    const { histogram } = macd(closes);
    macdHist = isNaN(histogram[i]) ? 0 : histogram[i];

    if (!isNaN(e20) && e20 > 0) pctVsEma20 = (closes[i] - e20) / e20 * 100;
    if (!isNaN(e50) && e50 > 0) pctVsEma50 = (closes[i] - e50) / e50 * 100;

    const avgVol = vols.slice(Math.max(0, i - 20), i).reduce((a, b) => a + b, 0) / 20;
    volRatio = avgVol > 0 ? vols[i] / avgVol : 1;
  }

  if (c1d.length >= 12) {
    const closes1d = c1d.map(c => c.close);
    const e200arr  = ema(closes1d, Math.min(200, closes1d.length));
    const last     = e200arr[e200arr.length - 1];
    const prev     = e200arr[Math.max(0, e200arr.length - 11)];
    if (!isNaN(last) && !isNaN(prev) && prev > 0) {
      ema200Slope = (last - prev) / prev * 100;
    }
  }

  // ── Scoring signals (same logic as Python market_classifier.py) ───────────
  if (bullish) {
    scores.TRENDING_BULL += 20; scores.RECOVERING += 10;
  } else {
    const pctD = pctVsEma20;
    if (pctD > -3)   { scores.RECOVERING += 15; scores.WEAKENING += 10; }
    else             { scores.TRENDING_BEAR += 25; scores.WEAKENING += 5; }
  }

  if (pctVsEma20 > 1.5)       scores.TRENDING_BULL += 15;
  else if (pctVsEma20 > 0)    { scores.RECOVERING += 12; scores.TRENDING_BULL += 5; }
  else if (pctVsEma20 > -2)   { scores.RANGING += 10; scores.WEAKENING += 10; }
  else                         scores.TRENDING_BEAR += 20;

  if (adxVal >= 35)      { bullish ? (scores.TRENDING_BULL += 20) : (scores.TRENDING_BEAR += 20); }
  else if (adxVal >= 25) { bullish ? (scores.TRENDING_BULL += 10, scores.RECOVERING += 5) : (scores.TRENDING_BEAR += 10, scores.WEAKENING += 5); }
  else if (adxVal >= 20) { scores.RANGING += 10; scores.WEAKENING += 5; }
  else                     scores.RANGING += 20;

  if (rsi4h >= 60)       scores.TRENDING_BULL += 12;
  else if (rsi4h >= 52)  { scores.RECOVERING += 8; scores.TRENDING_BULL += 4; }
  else if (rsi4h >= 45)  { scores.RANGING += 8; scores.WEAKENING += 4; }
  else if (rsi4h >= 38)  { scores.WEAKENING += 10; scores.TRENDING_BEAR += 5; }
  else                     scores.TRENDING_BEAR += 15;

  if (macdHist > 0)      { scores.TRENDING_BULL += 7; scores.RECOVERING += 3; }
  else if (macdHist < 0) { scores.TRENDING_BEAR += 7; scores.WEAKENING += 3; }
  else                     scores.RANGING += 5;

  if (ema200Slope > 0.1)       scores.TRENDING_BULL += 8;
  else if (ema200Slope > -0.1) { scores.RANGING += 5; scores.RECOVERING += 3; }
  else if (ema200Slope > -0.5) { scores.WEAKENING += 6; scores.TRENDING_BEAR += 2; }
  else                           scores.TRENDING_BEAR += 10;

  if (volRatio > 1.5) {
    const lead = (Object.keys(scores) as MarketRegime[]).reduce((a, b) => scores[a] > scores[b] ? a : b);
    scores[lead] += 5;
  } else if (volRatio < 0.7) {
    scores.RANGING += 3;
  }

  // Pick winner
  const regime = (Object.keys(scores) as MarketRegime[])
    .filter(k => k !== 'UNKNOWN')
    .reduce((a, b) => scores[a] > scores[b] ? a : b);

  const total = Object.values(scores).reduce((a, b) => a + b, 1);
  const rawConf = scores[regime] / total;
  const confidence = Math.round(50 + rawConf * 50);

  const meta = REGIMES[regime];
  return {
    regime, regimeLabel: meta.label, regimeEmoji: meta.emoji,
    regimeColor: meta.color, confidence, signalBias: meta.bias,
    whatItMeans: meta.meaning, bullish, btcPrice,
    indicators: { rsi4h, adx: adxVal, ema200Slope, macdHist, pctVsEma20, pctVsEma50 },
    scores: { ...scores },
  };
}
