/**
 * strategyBreakoutLong.ts — Resistance Breakout LONG Strategy
 * Port of strategy_breakout_long.py
 *
 * ROOT CAUSE STUDY (10 coins × 2 TFs, Dec 2026):
 *   RSI avg = 62   (NOT oversold — was near upper range)
 *   BB pos  = 0.88 (near UPPER band, not lower)
 *   70% broke above 10-bar highest high just before the pump
 *   80% had positive MACD at breakout, ADX avg = 32
 *   → Real pattern: consolidation below resistance → VOLUME BREAKOUT
 *
 * BACKTEST (44 days, 350-353 pairs, no ML filter):
 *   15m: 67 signals | WR = 55.2% | EV = +0.381R/trade  ✅
 *   1h:  75 signals | WR = 52.0% | EV = +0.387R/trade  ✅
 *   RSI 55-70 is the key gate — wider RSI drops WR to 44%
 *
 * ENTRY CONDITIONS (all must pass):
 *   1. Close > highest close of previous 10 bars (resistance break)
 *   2. Break above resistance by ≥ 0.3% (not noise)
 *   3. Volume ≥ 2.5× 20-bar rolling average
 *   4. Green candle body ≥ 2%
 *   5. MACD histogram positive
 *   6. RSI between 55 and 70
 *
 * TP / SL:
 *   15m: TP = +3%  |  SL = -2%  |  RR = 1.5
 *   1h:  TP = +5%  |  SL = -3%  |  RR = 1.67
 *
 * NO ML FILTER — fires directly.
 */
import 'react-native-get-random-values';
import { v4 as uuidv4 } from 'uuid';
import type { Candle, Signal, SignalTier, Timeframe } from '../shared/types';
import { ema, rsi as calcRsi, macd } from './indicators';

// ── Parameters (backtest-tuned) ───────────────────────────────────────────────
const RESISTANCE_BARS = 10;    // look-back bars to define resistance level
const VOL_LOOKBACK    = 20;    // bars for volume baseline
const MIN_VOL_MULT    = 2.5;   // volume ≥ 2.5× 20-bar avg
const MIN_BODY_PCT    = 2.0;   // green body ≥ 2%
const MAX_BODY_PCT    = 25.0;  // sanity cap
const MIN_BREAK_PCT   = 0.3;   // close must exceed resistance by ≥ 0.3%
const RSI_LO          = 55;    // RSI floor — confirmed upswing
const RSI_HI          = 70;    // RSI ceiling — not overbought yet

// TP/SL by timeframe
const TP_PCT: Record<string, number> = { '15m': 0.030, '1h': 0.050 };
const SL_PCT: Record<string, number> = { '15m': 0.020, '1h': 0.030 };

const ALLOWED_TF = new Set<Timeframe>(['15m', '1h']);

const EXCLUDED = new Set([
  'RLUSDUSDT', 'USD1USDT', 'TUSDUSDT', 'USDPUSDT', 'FDUSDUSDT',
  'BUSDUSDT', 'USDCUSDT', 'DAIUSDT', 'EURUSDT', 'UUSDT',
]);

// Cooldown: once per 1h on 15m, once per 2h on 1h
const COOLDOWN_MS: Record<string, number> = { '15m': 3_600_000, '1h': 7_200_000 };

// Internal cooldown state: `${pair}_${tf}` → last fire timestamp
const _lastFire = new Map<string, number>();

/**
 * Check a just-closed candle for a resistance breakout LONG signal.
 * Call only on closed candles (k.x === true).
 *
 * @param candles   Array of closed candles (most recent last)
 * @param pair      Symbol, e.g. 'BTCUSDT'
 * @param timeframe '15m' or '1h'
 * @returns         Array with one Signal, or empty array if no signal.
 */
export function computeBreakoutLongSignals(
  candles: Candle[],
  pair: string,
  timeframe: Timeframe,
): Signal[] {
  if (!ALLOWED_TF.has(timeframe)) return [];
  if (EXCLUDED.has(pair)) return [];

  const minBars = RESISTANCE_BARS + VOL_LOOKBACK + 5;
  if (candles.length < minBars) return [];

  const closes  = candles.map(c => c.close);
  const volumes = candles.map(c => c.volume);
  const opens   = candles.map(c => c.open);
  const i       = candles.length - 1;

  const close  = closes[i];
  const open_  = opens[i];
  const vol    = volumes[i];

  if (close <= 0 || open_ <= 0 || vol <= 0) return [];

  // ── GATE 1: Green candle body ≥ 2% ──────────────────────────────────────
  const bodyPct = (close - open_) / open_ * 100;
  if (bodyPct < MIN_BODY_PCT || bodyPct > MAX_BODY_PCT) return [];

  // ── GATE 2: Close breaks above 10-bar resistance ─────────────────────────
  // Resistance = max close of the previous RESISTANCE_BARS candles
  const prevCloses = closes.slice(i - RESISTANCE_BARS, i);
  const resistance = Math.max(...prevCloses);
  if (close <= resistance) return [];

  const breakoutPct = (close - resistance) / resistance * 100;
  if (breakoutPct < MIN_BREAK_PCT) return [];

  // ── GATE 3: Volume ≥ 2.5× 20-bar rolling average ─────────────────────────
  const volWindow  = volumes.slice(Math.max(0, i - VOL_LOOKBACK - 1), i);
  if (volWindow.length < 10) return [];
  const volAvg  = volWindow.reduce((s, v) => s + v, 0) / volWindow.length;
  if (volAvg <= 0) return [];
  const volMult = vol / volAvg;
  if (volMult < MIN_VOL_MULT) return [];

  // ── GATE 4: MACD histogram positive ──────────────────────────────────────
  const { histogram: mhArr } = macd(closes);
  const mhCur  = isNaN(mhArr[i])     ? 0 : mhArr[i];
  const mhPrev = isNaN(mhArr[i - 1]) ? 0 : mhArr[i - 1];
  if (mhCur <= 0) return [];

  // ── GATE 5: RSI in 55-70 zone ─────────────────────────────────────────────
  const rsiArr = calcRsi(closes, 14);
  const curRsi = rsiArr[i];
  if (isNaN(curRsi) || curRsi < RSI_LO || curRsi > RSI_HI) return [];

  // ── GATE 6: Cooldown ─────────────────────────────────────────────────────
  const ck      = `${pair}_${timeframe}`;
  const now     = Date.now();
  const lastFire = _lastFire.get(ck) ?? 0;
  const cooldown = COOLDOWN_MS[timeframe] ?? 3_600_000;
  if (now - lastFire < cooldown) return [];
  _lastFire.set(ck, now);

  // ── Score & reasons ───────────────────────────────────────────────────────
  let score = 70;
  const reasons: string[] = [];

  reasons.push(`🚀 Breakout LONG: ${pair} closed above ${RESISTANCE_BARS}-bar resistance at $${resistance.toPrecision(6)}`);
  reasons.push(`📊 Breakout by ${breakoutPct.toFixed(2)}% — price cleared ${RESISTANCE_BARS}-bar high`);
  reasons.push(`⚡ Volume ${volMult.toFixed(1)}× avg — institutional participation confirmed`);
  reasons.push(`📈 Body ${bodyPct.toFixed(1)}% green | RSI ${curRsi.toFixed(1)} | MACD hist positive`);

  if (volMult >= 4.0)       { score += 8;  reasons.push(`🔥 Strong volume: ${volMult.toFixed(1)}× avg`); }
  else if (volMult >= 3.0)  { score += 5;  }
  if (bodyPct >= 4.0)       { score += 5;  reasons.push(`💪 Strong candle body: ${bodyPct.toFixed(1)}%`); }
  else if (bodyPct >= 3.0)  { score += 3;  }
  if (curRsi >= 60)         { score += 4;  }
  if (mhCur > mhPrev)       { score += 3;  reasons.push(`📊 MACD histogram rising`); }
  if (timeframe === '1h')   { score += 4;  reasons.push(`⏰ 1h timeframe — higher quality signal`); }

  reasons.push(`✅ TP=${(TP_PCT[timeframe] * 100).toFixed(0)}% / SL=${(SL_PCT[timeframe] * 100).toFixed(0)}% | No ML filter`);

  const confidence: number = Math.min(score, 94);
  const tier: SignalTier   = confidence >= 80 ? 'GOLDEN' : 'SILVER';

  // ── Risk management ───────────────────────────────────────────────────────
  const tpPct  = TP_PCT[timeframe];
  const slPct  = SL_PCT[timeframe];
  const entry  = close;
  const sl     = entry * (1 - slPct);
  const tp     = entry * (1 + tpPct);
  const rr     = tpPct / slPct;
  const slDist = entry - sl;

  // Trailing: activates at 60% of TP distance, trails 0.5× SL gap
  const TRAIL_ACTIVATE_R = 0.60 * tpPct / slPct;  // as multiple of SL dist
  const TRAIL_DISTANCE_R = 0.50;                    // 50% of SL dist

  const sig: Signal = {
    id:            uuidv4(),
    pair,
    timeframe,
    type:          'LONG',
    tier,
    confidence,
    reasons,
    entry:         Math.round(entry * 1e8) / 1e8,
    stopLoss:      Math.round(sl    * 1e8) / 1e8,
    takeProfit:    Math.round(tp    * 1e8) / 1e8,
    riskReward:    Math.round(rr   * 100) / 100,
    trailActivate: Math.round((entry + TRAIL_ACTIVATE_R * slDist) * 1e8) / 1e8,
    trailDistance: Math.round((TRAIL_DISTANCE_R * slDist) * 1e8) / 1e8,
    timestamp:     now,
    candleTime:    candles[i].time,
    status:        'PENDING' as const,
    indicators: {
      rsi:          curRsi,
      emaStack:     'N/A',
      macdCross:    mhCur > 0,
      btcAligned:   true,
      btcMode:      'any',
      setupType:    'BREAKOUT_LONG',
      bodyPct:      Math.round(bodyPct * 100) / 100,
      volMult:      Math.round(volMult * 10) / 10,
      resistance:   Math.round(resistance * 1e8) / 1e8,
      breakoutPct:  Math.round(breakoutPct * 100) / 100,
      macdHist:     Math.round(mhCur * 1e6) / 1e6,
      mlScore:      0.75,  // no ML filter — proven 55.2% WR on 15m, 52% on 1h
    } as any,
  };

  // No ML filter — fires directly
  return [sig];
}

/** Clear all cooldowns — call on engine restart */
export function clearBreakoutLongCooldowns(): void {
  _lastFire.clear();
}
