/**
 * patterns.ts — Candlestick pattern detection for LONG and SHORT
 * Ports talib patterns used in Python engine strategies
 */

import type { Candle } from '../shared/types';

// ─── Helpers ──────────────────────────────────────────────────────────────────
const bodySize = (c: Candle) => Math.abs(c.close - c.open);
const range    = (c: Candle) => c.high - c.low;
const isBull   = (c: Candle) => c.close > c.open;
const isBear   = (c: Candle) => c.close < c.open;

// ─── BULLISH patterns ─────────────────────────────────────────────────────────

export function isHammer(c: Candle): boolean {
  const body = bodySize(c);
  const lowerWick = Math.min(c.open, c.close) - c.low;
  const upperWick = c.high - Math.max(c.open, c.close);
  return lowerWick >= body * 2 && upperWick <= body * 0.3 && range(c) > 0;
}

export function isBullishEngulfing(prev: Candle, curr: Candle): boolean {
  return isBear(prev) && isBull(curr) &&
    curr.open < prev.close && curr.close > prev.open;
}

export function isBullishHarami(prev: Candle, curr: Candle): boolean {
  return isBear(prev) && isBull(curr) &&
    curr.open > prev.close && curr.close < prev.open &&
    bodySize(curr) < bodySize(prev) * 0.6;
}

export function isInvertedHammer(c: Candle): boolean {
  const body = bodySize(c);
  const upperWick = c.high - Math.max(c.open, c.close);
  const lowerWick = Math.min(c.open, c.close) - c.low;
  return upperWick >= body * 2 && lowerWick <= body * 0.3 && range(c) > 0;
}

export function isPiercingLine(prev: Candle, curr: Candle): boolean {
  if (!isBear(prev) || !isBull(curr)) return false;
  const midpoint = (prev.open + prev.close) / 2;
  return curr.open < prev.close && curr.close > midpoint && curr.close < prev.open;
}

export function isDragonFlyDoji(c: Candle): boolean {
  const body = bodySize(c);
  const lowerWick = Math.min(c.open, c.close) - c.low;
  return body <= range(c) * 0.1 && lowerWick >= range(c) * 0.6;
}

export function isDoji(c: Candle): boolean {
  return bodySize(c) <= range(c) * 0.1;
}

export function isBullishMarubozu(c: Candle): boolean {
  const body = bodySize(c);
  return isBull(c) && body >= range(c) * 0.9;
}

export function isMorningStar(c1: Candle, c2: Candle, c3: Candle): boolean {
  return isBear(c1) && bodySize(c2) <= range(c2) * 0.3 &&
    isBull(c3) && c3.close > (c1.open + c1.close) / 2;
}

export function isThreeWhiteSoldiers(c1: Candle, c2: Candle, c3: Candle): boolean {
  return isBull(c1) && isBull(c2) && isBull(c3) &&
    c2.open > c1.open && c2.open < c1.close &&
    c3.open > c2.open && c3.open < c2.close &&
    c3.close > c2.close && c2.close > c1.close;
}

export function isBullishPinBar(c: Candle, atrVal: number): boolean {
  const lowerWick = Math.min(c.open, c.close) - c.low;
  return lowerWick >= atrVal * 1.5 && bodySize(c) <= atrVal * 0.5;
}

export function isTweezerBottom(prev: Candle, curr: Candle, atrVal: number): boolean {
  return Math.abs(prev.low - curr.low) <= atrVal * 0.1 &&
    isBear(prev) && isBull(curr);
}

// ─── BEARISH patterns ─────────────────────────────────────────────────────────

export function isBearishEngulfing(prev: Candle, curr: Candle): boolean {
  return isBull(prev) && isBear(curr) &&
    curr.open > prev.close && curr.close < prev.open;
}

export function isShootingStar(c: Candle): boolean {
  const body = bodySize(c);
  const upperWick = c.high - Math.max(c.open, c.close);
  const lowerWick = Math.min(c.open, c.close) - c.low;
  return upperWick >= body * 2 && lowerWick <= body * 0.3 && range(c) > 0;
}

export function isEveningStar(c1: Candle, c2: Candle, c3: Candle): boolean {
  return isBull(c1) && bodySize(c2) <= range(c2) * 0.3 &&
    isBear(c3) && c3.close < (c1.open + c1.close) / 2;
}

export function isHangingMan(c: Candle): boolean {
  // Same shape as hammer but appears in uptrend context
  const body = bodySize(c);
  const lowerWick = Math.min(c.open, c.close) - c.low;
  const upperWick = c.high - Math.max(c.open, c.close);
  return lowerWick >= body * 2 && upperWick <= body * 0.3;
}

export function isBearishHarami(prev: Candle, curr: Candle): boolean {
  return isBull(prev) && isBear(curr) &&
    curr.open < prev.close && curr.close > prev.open &&
    bodySize(curr) < bodySize(prev) * 0.6;
}

export function isThreeBlackCrows(c1: Candle, c2: Candle, c3: Candle): boolean {
  return isBear(c1) && isBear(c2) && isBear(c3) &&
    c2.open < c1.open && c2.open > c1.close &&
    c3.open < c2.open && c3.open > c2.close &&
    c3.close < c2.close && c2.close < c1.close;
}

export function isBearishPinBar(c: Candle, atrVal: number): boolean {
  const upperWick = c.high - Math.max(c.open, c.close);
  return upperWick >= atrVal * 1.5 && bodySize(c) <= atrVal * 0.5;
}

// ─── Structural patterns ──────────────────────────────────────────────────────

export interface DoubleBottomResult {
  depthPct: string;
}

export function findDoubleBottom(candles: Candle[], i: number, lookback: number): DoubleBottomResult | null {
  if (i < lookback) return null;
  const slice = candles.slice(i - lookback, i + 1);
  const lows  = slice.map(c => c.low);
  const minLow = Math.min(...lows);
  const idx1   = lows.indexOf(minLow);
  if (idx1 >= lows.length - 5) return null;
  const secondMin = Math.min(...lows.slice(idx1 + 3));
  const pct = Math.abs(secondMin - minLow) / minLow;
  if (pct > 0.03) return null; // too far apart
  const depth = (Math.max(...lows) - minLow) / Math.max(...lows) * 100;
  return { depthPct: depth.toFixed(1) };
}

export interface FVGResult {
  top: number; bot: number; mid: number;
  size: number; type: 'bull' | 'bear';
}

export function findFVG(
  candles: Candle[], atrVal: number, i: number,
  dir: 'bull' | 'bear', lookback: number, minSizeATR: number,
): FVGResult | null {
  const start = Math.max(2, i - lookback);
  for (let j = i; j >= start; j--) {
    if (j < 2 || j >= candles.length) continue;
    if (dir === 'bull') {
      const gap = candles[j].low - candles[j - 2].high;
      if (gap >= atrVal * minSizeATR) {
        return { top: candles[j].low, bot: candles[j - 2].high,
          mid: (candles[j].low + candles[j - 2].high) / 2,
          size: gap, type: 'bull' };
      }
    } else {
      const gap = candles[j - 2].low - candles[j].high;
      if (gap >= atrVal * minSizeATR) {
        return { top: candles[j - 2].low, bot: candles[j].high,
          mid: (candles[j - 2].low + candles[j].high) / 2,
          size: gap, type: 'bear' };
      }
    }
  }
  return null;
}

export interface SRLevel { price: number; strength: number }

export function detectSR(highs: number[], lows: number[], lookback: number): SRLevel[] {
  const n = Math.min(highs.length, lookback);
  const levels: SRLevel[] = [];
  const start = highs.length - n;
  for (let i = start + 1; i < highs.length - 1; i++) {
    // Swing high
    if (highs[i] > highs[i - 1] && highs[i] > highs[i + 1]) {
      let strength = 1;
      for (let j = start; j < highs.length; j++) {
        if (Math.abs(highs[j] - highs[i]) / highs[i] < 0.005) strength++;
      }
      levels.push({ price: highs[i], strength });
    }
    // Swing low
    if (lows[i] < lows[i - 1] && lows[i] < lows[i + 1]) {
      let strength = 1;
      for (let j = start; j < lows.length; j++) {
        if (Math.abs(lows[j] - lows[i]) / lows[i] < 0.005) strength++;
      }
      levels.push({ price: lows[i], strength });
    }
  }
  return levels.sort((a, b) => b.strength - a.strength).slice(0, 20);
}
