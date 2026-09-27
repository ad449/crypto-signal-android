/**
 * indicators.ts — Pure TS implementations of RSI, EMA, ATR, MACD, OBV
 * Matches talib output used in the Python engine exactly.
 */

// ─── EMA ──────────────────────────────────────────────────────────────────────
export function ema(data: number[], period: number): number[] {
  const result: number[] = new Array(data.length).fill(NaN);
  if (data.length < period) return result;
  const k = 2 / (period + 1);
  // seed with SMA of first `period` values
  let sum = 0;
  for (let i = 0; i < period; i++) sum += data[i];
  result[period - 1] = sum / period;
  for (let i = period; i < data.length; i++) {
    result[i] = data[i] * k + result[i - 1] * (1 - k);
  }
  return result;
}

// ─── RSI ──────────────────────────────────────────────────────────────────────
export function rsi(closes: number[], period = 14): number[] {
  const result: number[] = new Array(closes.length).fill(NaN);
  if (closes.length <= period) return result;

  let avgGain = 0;
  let avgLoss = 0;

  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff > 0) avgGain += diff;
    else          avgLoss += Math.abs(diff);
  }
  avgGain /= period;
  avgLoss /= period;

  if (avgLoss === 0) { result[period] = 100; }
  else { const rs = avgGain / avgLoss; result[period] = 100 - 100 / (1 + rs); }

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? Math.abs(diff) : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    if (avgLoss === 0) result[i] = 100;
    else { const rs = avgGain / avgLoss; result[i] = 100 - 100 / (1 + rs); }
  }
  return result;
}

// ─── ATR ──────────────────────────────────────────────────────────────────────
export function atr(highs: number[], lows: number[], closes: number[], period = 14): number[] {
  const result: number[] = new Array(closes.length).fill(NaN);
  if (closes.length < period + 1) return result;

  const trueRanges: number[] = [];
  for (let i = 1; i < closes.length; i++) {
    const hl  = highs[i]  - lows[i];
    const hpc = Math.abs(highs[i]  - closes[i - 1]);
    const lpc = Math.abs(lows[i]   - closes[i - 1]);
    trueRanges.push(Math.max(hl, hpc, lpc));
  }

  // First ATR = SMA of first `period` TRs
  let atrVal = trueRanges.slice(0, period).reduce((a, b) => a + b, 0) / period;
  result[period] = atrVal;

  for (let i = period; i < trueRanges.length; i++) {
    atrVal = (atrVal * (period - 1) + trueRanges[i]) / period;
    result[i + 1] = atrVal;
  }
  return result;
}

// ─── MACD ─────────────────────────────────────────────────────────────────────
export function macd(
  closes: number[],
  fast = 12, slow = 26, signal = 9,
): { macdLine: number[]; signalLine: number[]; histogram: number[] } {
  const emaFast   = ema(closes, fast);
  const emaSlow   = ema(closes, slow);
  const macdLine  = closes.map((_, i) =>
    isNaN(emaFast[i]) || isNaN(emaSlow[i]) ? NaN : emaFast[i] - emaSlow[i],
  );
  // Signal = EMA of macdLine (only over non-NaN values)
  const validStart = macdLine.findIndex(v => !isNaN(v));
  const signalLine: number[] = new Array(closes.length).fill(NaN);
  if (validStart >= 0) {
    const k = 2 / (signal + 1);
    let seed = 0; let count = 0;
    for (let i = validStart; i < validStart + signal && i < macdLine.length; i++) {
      seed += macdLine[i]; count++;
    }
    if (count === signal) {
      signalLine[validStart + signal - 1] = seed / signal;
      for (let i = validStart + signal; i < closes.length; i++) {
        signalLine[i] = macdLine[i] * k + signalLine[i - 1] * (1 - k);
      }
    }
  }
  const histogram = closes.map((_, i) =>
    isNaN(macdLine[i]) || isNaN(signalLine[i]) ? NaN : macdLine[i] - signalLine[i],
  );
  return { macdLine, signalLine, histogram };
}

// ─── OBV ──────────────────────────────────────────────────────────────────────
export function obv(closes: number[], volumes: number[]): number[] {
  const result: number[] = new Array(closes.length).fill(0);
  result[0] = volumes[0];
  for (let i = 1; i < closes.length; i++) {
    if (closes[i] > closes[i - 1])      result[i] = result[i - 1] + volumes[i];
    else if (closes[i] < closes[i - 1]) result[i] = result[i - 1] - volumes[i];
    else                                 result[i] = result[i - 1];
  }
  return result;
}

// ─── Sampled RSI (simulate HTF from LTF candles) ──────────────────────────────
export function sampledRsi(closes: number[], step: number, period = 14): number[] {
  if (step <= 1) return rsi(closes, period);
  const sampled: number[] = [];
  const idxMap:  number[] = [];
  for (let i = 0; i < closes.length; i += step) {
    sampled.push(closes[i]);
    idxMap.push(i);
  }
  const sampledRsiArr = rsi(sampled, period);
  // Expand back to original length (forward-fill)
  const result: number[] = new Array(closes.length).fill(NaN);
  for (let s = 0; s < idxMap.length; s++) {
    const start = idxMap[s];
    const end   = s + 1 < idxMap.length ? idxMap[s + 1] : closes.length;
    for (let i = start; i < end; i++) result[i] = sampledRsiArr[s];
  }
  return result;
}

// ─── Sampled EMA (simulate HTF EMA from LTF candles) ─────────────────────────
export function sampledEma(closes: number[], step: number, period = 200): number[] {
  if (step <= 1) return ema(closes, period);
  const sampled: number[] = [];
  const idxMap:  number[] = [];
  for (let i = 0; i < closes.length; i += step) {
    sampled.push(closes[i]);
    idxMap.push(i);
  }
  const sampledEmaArr = ema(sampled, period);
  const result: number[] = new Array(closes.length).fill(NaN);
  for (let s = 0; s < idxMap.length; s++) {
    const start = idxMap[s];
    const end   = s + 1 < idxMap.length ? idxMap[s + 1] : closes.length;
    for (let i = start; i < end; i++) result[i] = sampledEmaArr[s];
  }
  return result;
}
