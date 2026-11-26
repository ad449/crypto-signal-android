/**
 * indicators.ts — Pure TypeScript technical indicators
 * Matches talib output used in the Python engine exactly.
 * EMA, RSI, ATR, MACD, ADX, OBV, Bollinger Bands
 */

// ─── EMA ──────────────────────────────────────────────────────────────────────
export function ema(data: number[], period: number): number[] {
  const result: number[] = new Array(data.length).fill(NaN);
  if (data.length < period) return result;
  const k = 2 / (period + 1);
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
  let avgGain = 0, avgLoss = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff > 0) avgGain += diff;
    else          avgLoss += Math.abs(diff);
  }
  avgGain /= period;
  avgLoss /= period;
  const rs0 = avgLoss === 0 ? Infinity : avgGain / avgLoss;
  result[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + rs0);
  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    result[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return result;
}

// ─── ATR ──────────────────────────────────────────────────────────────────────
export function atr(highs: number[], lows: number[], closes: number[], period = 14): number[] {
  const result: number[] = new Array(closes.length).fill(NaN);
  if (closes.length < period + 1) return result;
  const tr: number[] = [NaN];
  for (let i = 1; i < closes.length; i++) {
    tr.push(Math.max(
      highs[i] - lows[i],
      Math.abs(highs[i] - closes[i - 1]),
      Math.abs(lows[i]  - closes[i - 1]),
    ));
  }
  let atrVal = 0;
  for (let i = 1; i <= period; i++) atrVal += tr[i];
  atrVal /= period;
  result[period] = atrVal;
  for (let i = period + 1; i < closes.length; i++) {
    atrVal = (atrVal * (period - 1) + tr[i]) / period;
    result[i] = atrVal;
  }
  return result;
}

// ─── MACD ─────────────────────────────────────────────────────────────────────
export function macd(
  closes: number[],
  fast = 12, slow = 26, signal = 9,
): { macdLine: number[]; signalLine: number[]; histogram: number[] } {
  const emaFast  = ema(closes, fast);
  const emaSlow  = ema(closes, slow);
  const macdLine = closes.map((_, i) =>
    isNaN(emaFast[i]) || isNaN(emaSlow[i]) ? NaN : emaFast[i] - emaSlow[i],
  );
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

// ─── ADX ──────────────────────────────────────────────────────────────────────
export function adx(highs: number[], lows: number[], closes: number[], period = 14): number[] {
  const result: number[] = new Array(closes.length).fill(NaN);
  const n = closes.length;
  if (n < period * 2) return result;

  // True Range and Directional Movement
  const trArr:  number[] = [0];
  const dmPlus: number[] = [0];
  const dmMinus:number[] = [0];

  for (let i = 1; i < n; i++) {
    const tr = Math.max(
      highs[i] - lows[i],
      Math.abs(highs[i] - closes[i - 1]),
      Math.abs(lows[i]  - closes[i - 1]),
    );
    const upMove   = highs[i]  - highs[i - 1];
    const downMove = lows[i - 1] - lows[i];
    trArr.push(tr);
    dmPlus.push(upMove > downMove && upMove > 0 ? upMove : 0);
    dmMinus.push(downMove > upMove && downMove > 0 ? downMove : 0);
  }

  // Smooth with Wilder's method
  const smoothTR    = wilder(trArr,   period);
  const smoothDMPlus = wilder(dmPlus, period);
  const smoothDMMinus= wilder(dmMinus,period);

  // DI+ and DI-
  const diPlus:  number[] = smoothTR.map((t, i) => t === 0 ? 0 : (smoothDMPlus[i]  / t) * 100);
  const diMinus: number[] = smoothTR.map((t, i) => t === 0 ? 0 : (smoothDMMinus[i] / t) * 100);

  // DX
  const dx: number[] = diPlus.map((p, i) => {
    const sum = p + diMinus[i];
    return sum === 0 ? 0 : Math.abs(p - diMinus[i]) / sum * 100;
  });

  // ADX = Wilder smooth of DX
  const adxArr = wilder(dx, period);
  for (let i = period * 2; i < n; i++) {
    result[i] = adxArr[i];
  }
  return result;
}

function wilder(data: number[], period: number): number[] {
  const result: number[] = new Array(data.length).fill(0);
  if (data.length < period) return result;
  let sum = 0;
  for (let i = 0; i < period; i++) sum += data[i];
  result[period - 1] = sum / period;
  for (let i = period; i < data.length; i++) {
    result[i] = (result[i - 1] * (period - 1) + data[i]) / period;
  }
  return result;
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

// ─── Bollinger Bands ──────────────────────────────────────────────────────────
export function bollingerBands(
  closes: number[], period = 20, stdDev = 2,
): { upper: number[]; middle: number[]; lower: number[] } {
  const middle = ema(closes, period);
  const upper  = new Array(closes.length).fill(NaN);
  const lower  = new Array(closes.length).fill(NaN);
  for (let i = period - 1; i < closes.length; i++) {
    const slice = closes.slice(i - period + 1, i + 1);
    const mean  = slice.reduce((a, b) => a + b, 0) / period;
    const std   = Math.sqrt(slice.reduce((s, v) => s + (v - mean) ** 2, 0) / period);
    upper[i] = middle[i] + stdDev * std;
    lower[i] = middle[i] - stdDev * std;
  }
  return { upper, middle, lower };
}

// ─── Helpers for HTF simulation ───────────────────────────────────────────────
export function sampledRsi(closes: number[], step: number, period = 14): number[] {
  if (step <= 1) return rsi(closes, period);
  const sampled: number[] = [];
  const idxMap:  number[] = [];
  for (let i = 0; i < closes.length; i += step) {
    sampled.push(closes[i]);
    idxMap.push(i);
  }
  const sampledArr = rsi(sampled, period);
  const result: number[] = new Array(closes.length).fill(NaN);
  for (let s = 0; s < idxMap.length; s++) {
    const start = idxMap[s];
    const end   = s + 1 < idxMap.length ? idxMap[s + 1] : closes.length;
    for (let i = start; i < end; i++) result[i] = sampledArr[s];
  }
  return result;
}

export function sampledEma(closes: number[], step: number, period = 200): number[] {
  if (step <= 1) return ema(closes, period);
  const sampled: number[] = [];
  const idxMap:  number[] = [];
  for (let i = 0; i < closes.length; i += step) {
    sampled.push(closes[i]);
    idxMap.push(i);
  }
  const sampledArr = ema(sampled, period);
  const result: number[] = new Array(closes.length).fill(NaN);
  for (let s = 0; s < idxMap.length; s++) {
    const start = idxMap[s];
    const end   = s + 1 < idxMap.length ? idxMap[s + 1] : closes.length;
    for (let i = start; i < end; i++) result[i] = sampledArr[s];
  }
  return result;
}
