/**
 * patterns.ts — Candlestick pattern detection
 * Ported from talib functions used in strategy_rsi_confluence.py
 */

import type { Candle } from '../shared/types';

// ─── Helpers ──────────────────────────────────────────────────────────────────
const body  = (c: Candle) => Math.abs(c.close - c.open);
const upper = (c: Candle) => c.high - Math.max(c.open, c.close);
const lower = (c: Candle) => Math.min(c.open, c.close) - c.low;
const range = (c: Candle) => c.high - c.low;
const isBull = (c: Candle) => c.close >= c.open;

// ─── Single-candle patterns ───────────────────────────────────────────────────

/** Hammer: small body near top, long lower wick ≥ 2× body, tiny upper wick */
export function isHammer(c: Candle): boolean {
  const b = body(c); const l = lower(c); const u = upper(c);
  if (b === 0) return false;
  return l >= 2 * b && u <= 0.3 * b && range(c) > 0;
}

/** Inverted Hammer: small body near bottom, long upper wick */
export function isInvertedHammer(c: Candle): boolean {
  const b = body(c); const u = upper(c); const l = lower(c);
  if (b === 0) return false;
  return u >= 2 * b && l <= 0.3 * b;
}

/** Shooting Star: inverted hammer in downtrend context (bearish) */
export function isShootingStar(c: Candle): boolean {
  const b = body(c); const u = upper(c); const l = lower(c);
  if (b === 0) return false;
  return !isBull(c) && u >= 2 * b && l <= 0.3 * b;
}

/** Dragonfly Doji: very small body, no upper wick, long lower wick */
export function isDragonFlyDoji(c: Candle): boolean {
  const b = body(c); const r = range(c);
  if (r === 0) return false;
  return b / r < 0.05 && lower(c) > 0.8 * r;
}

/** Gravestone Doji: very small body, no lower wick, long upper wick */
export function isGravestoneDoji(c: Candle): boolean {
  const b = body(c); const r = range(c);
  if (r === 0) return false;
  return b / r < 0.05 && upper(c) > 0.8 * r;
}

/** Doji: body ≤ 5% of range */
export function isDoji(c: Candle): boolean {
  const r = range(c);
  if (r === 0) return false;
  return body(c) / r < 0.05;
}

/** Bullish Marubozu: full bull candle, almost no wicks */
export function isBullishMarubozu(c: Candle): boolean {
  const r = range(c);
  if (r === 0) return false;
  return isBull(c) && body(c) / r > 0.92;
}

/** Bearish Marubozu: full bear candle, almost no wicks */
export function isBearishMarubozu(c: Candle): boolean {
  const r = range(c);
  if (r === 0) return false;
  return !isBull(c) && body(c) / r > 0.92;
}

/** Pin Bar: long wick rejection (bullish = lower wick dominant) */
export function isBullishPinBar(c: Candle, atrVal: number): boolean {
  const l = lower(c); const b = body(c); const u = upper(c);
  return l >= 2.5 * b && l >= 2 * u && l >= 0.6 * atrVal;
}

export function isBearishPinBar(c: Candle, atrVal: number): boolean {
  const u = upper(c); const b = body(c); const l = lower(c);
  return u >= 2.5 * b && u >= 2 * l && u >= 0.6 * atrVal;
}

// ─── Two-candle patterns ─────────────────────────────────────────────────────

/** Bullish Engulfing: bearish candle fully engulfed by bull candle */
export function isBullishEngulfing(prev: Candle, curr: Candle): boolean {
  return !isBull(prev) && isBull(curr) &&
    curr.open  <= prev.close &&
    curr.close >= prev.open  &&
    body(curr)  > body(prev);
}

/** Bearish Engulfing */
export function isBearishEngulfing(prev: Candle, curr: Candle): boolean {
  return isBull(prev) && !isBull(curr) &&
    curr.open  >= prev.close &&
    curr.close <= prev.open  &&
    body(curr)  > body(prev);
}

/** Bullish Harami: large bearish candle contains small bull candle */
export function isBullishHarami(prev: Candle, curr: Candle): boolean {
  return !isBull(prev) && isBull(curr) &&
    curr.open  > prev.close &&
    curr.close < prev.open  &&
    body(curr)  < body(prev) * 0.6;
}

/** Bearish Harami */
export function isBearishHarami(prev: Candle, curr: Candle): boolean {
  return isBull(prev) && !isBull(curr) &&
    curr.open  < prev.close &&
    curr.close > prev.open  &&
    body(curr)  < body(prev) * 0.6;
}

/** Tweezer Bottom: two candles with matching lows */
export function isTweezerBottom(prev: Candle, curr: Candle, atrVal: number): boolean {
  return Math.abs(prev.low - curr.low) <= atrVal * 0.1 &&
    !isBull(prev) && isBull(curr);
}

/** Tweezer Top */
export function isTweezerTop(prev: Candle, curr: Candle, atrVal: number): boolean {
  return Math.abs(prev.high - curr.high) <= atrVal * 0.1 &&
    isBull(prev) && !isBull(curr);
}

/** Piercing Line: bearish candle, then bull candle opens below low, closes above midpoint */
export function isPiercingLine(prev: Candle, curr: Candle): boolean {
  const mid = (prev.open + prev.close) / 2;
  return !isBull(prev) && isBull(curr) &&
    curr.open  < prev.close &&
    curr.close > mid        &&
    curr.close < prev.open;
}

// ─── Three-candle patterns ───────────────────────────────────────────────────

/** Morning Star: bearish, small indecision, bullish */
export function isMorningStar(c1: Candle, c2: Candle, c3: Candle): boolean {
  return !isBull(c1) && body(c1) > 0 &&
    body(c2) < body(c1) * 0.4 &&
    isBull(c3) &&
    c3.close > (c1.open + c1.close) / 2;
}

/** Evening Star: bullish, small indecision, bearish */
export function isEveningStar(c1: Candle, c2: Candle, c3: Candle): boolean {
  return isBull(c1) && body(c1) > 0 &&
    body(c2) < body(c1) * 0.4 &&
    !isBull(c3) &&
    c3.close < (c1.open + c1.close) / 2;
}

/** Three White Soldiers: three consecutive bull candles with higher closes */
export function isThreeWhiteSoldiers(c1: Candle, c2: Candle, c3: Candle): boolean {
  return isBull(c1) && isBull(c2) && isBull(c3) &&
    c2.open > c1.open && c2.close > c1.close &&
    c3.open > c2.open && c3.close > c2.close &&
    body(c1) > 0 && body(c2) > 0 && body(c3) > 0;
}

/** Three Black Crows */
export function isThreeBlackCrows(c1: Candle, c2: Candle, c3: Candle): boolean {
  return !isBull(c1) && !isBull(c2) && !isBull(c3) &&
    c2.open < c1.open && c2.close < c1.close &&
    c3.open < c2.open && c3.close < c2.close &&
    body(c1) > 0 && body(c2) > 0 && body(c3) > 0;
}

// ─── Price-structure patterns ─────────────────────────────────────────────────

interface DoublePatternResult { depthPct: string }

/** Double Bottom: two lows within tolerance */
export function findDoubleBottom(
  candles: Candle[], idx: number, lookback = 40, tol = 0.015,
): DoublePatternResult | null {
  if (idx < lookback + 5) return null;
  const currLow = candles[idx].low;
  for (let j = idx - 5; j >= idx - lookback; j--) {
    const prevLow = candles[j].low;
    if (Math.abs(currLow - prevLow) / currLow < tol) {
      // Ensure there's a peak between them
      const midHigh = Math.max(...candles.slice(j + 1, idx).map(c => c.high));
      const depth   = (midHigh - currLow) / currLow;
      if (depth > 0.005) {
        return { depthPct: (depth * 100).toFixed(2) };
      }
    }
  }
  return null;
}

/** Double Top */
export function findDoubleTop(
  candles: Candle[], idx: number, lookback = 40, tol = 0.015,
): DoublePatternResult | null {
  if (idx < lookback + 5) return null;
  const currHigh = candles[idx].high;
  for (let j = idx - 5; j >= idx - lookback; j--) {
    const prevHigh = candles[j].high;
    if (Math.abs(currHigh - prevHigh) / currHigh < tol) {
      const midLow  = Math.min(...candles.slice(j + 1, idx).map(c => c.low));
      const depth   = (currHigh - midLow) / currHigh;
      if (depth > 0.005) {
        return { depthPct: (depth * 100).toFixed(2) };
      }
    }
  }
  return null;
}

// ─── Fair Value Gap ────────────────────────────────────────────────────────────

interface FVG { top: number; bot: number; mid: number; type: string; size: number }

export function findFVG(
  candles: Candle[], atrVal: number, idx: number,
  direction: 'bull' | 'bear', lookback = 30, minSizeAtr = 0.3,
): FVG | null {
  const start = Math.max(2, idx - lookback);
  // Walk backwards looking for 3-candle imbalance
  for (let i = idx; i >= start + 2; i--) {
    const c1 = candles[i - 2];
    const c3 = candles[i];
    if (direction === 'bull') {
      // Bull FVG: gap between c1.low and c3.high (c2 moved up fast)
      const gap = c3.low - c1.high;  // Wait — bull FVG: c1.high < c3.low
      if (gap > minSizeAtr * atrVal) {
        const mid = (c1.high + c3.low) / 2;
        return { top: c3.low, bot: c1.high, mid, type: 'bull', size: gap };
      }
    } else {
      const gap = c1.low - c3.high;
      if (gap > minSizeAtr * atrVal) {
        const mid = (c3.high + c1.low) / 2;
        return { top: c1.low, bot: c3.high, mid, type: 'bear', size: gap };
      }
    }
  }
  return null;
}

// ─── S/R levels ──────────────────────────────────────────────────────────────

export interface SRLevel { price: number; strength: number }

export function detectSR(
  highs: number[], lows: number[], lookback = 80, tol = 0.008,
): SRLevel[] {
  const pivots: number[] = [];
  const start = Math.max(0, highs.length - lookback);
  for (let i = start + 2; i < highs.length - 2; i++) {
    // Pivot high
    if (highs[i] > highs[i-1] && highs[i] > highs[i-2] &&
        highs[i] > highs[i+1] && highs[i] > highs[i+2]) pivots.push(highs[i]);
    // Pivot low
    if (lows[i]  < lows[i-1]  && lows[i]  < lows[i-2]  &&
        lows[i]  < lows[i+1]  && lows[i]  < lows[i+2])  pivots.push(lows[i]);
  }

  // Cluster nearby pivots
  const levels: SRLevel[] = [];
  const used = new Set<number>();
  for (let i = 0; i < pivots.length; i++) {
    if (used.has(i)) continue;
    let sum = pivots[i]; let count = 1;
    for (let j = i + 1; j < pivots.length; j++) {
      if (!used.has(j) && Math.abs(pivots[j] - pivots[i]) / pivots[i] < tol) {
        sum += pivots[j]; count++; used.add(j);
      }
    }
    levels.push({ price: sum / count, strength: count });
    used.add(i);
  }
  return levels.sort((a, b) => b.strength - a.strength);
}
