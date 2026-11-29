/**
 * strategyRSI.ts — RSI Confluence Strategy (LONG + SHORT)
 * Fires on ALL timeframes when RSI is in extreme zones
 * Port of strategy_rsi_confluence.py
 */

import 'react-native-get-random-values';
import { v4 as uuidv4 } from 'uuid';
import type { Candle, Signal, SignalTier, Timeframe } from '../shared/types';
import { ema, rsi, atr, macd } from './indicators';
import {
  isHammer, isBullishEngulfing, isMorningStar, isBullishPinBar, isTweezerBottom,
  isShootingStar, isBearishEngulfing, isEveningStar, isHangingMan, isBearishHarami,
} from './patterns';
import { isMLApproved } from './mlScorer';

const RSI_OS      = 33;   // oversold threshold
const RSI_OB      = 67;   // overbought threshold
const MIN_RR      = 2.0;
const TRAIL_ACT_R = 0.8;
const TRAIL_DST_R = 0.4;

export function computeRSISignals(
  candles: Candle[], pair: string, timeframe: Timeframe,
): Signal[] {
  if (candles.length < 60) return [];

  const opens  = candles.map(c => c.open);
  const highs  = candles.map(c => c.high);
  const lows   = candles.map(c => c.low);
  const closes = candles.map(c => c.close);
  const i = candles.length - 1;

  const rsiArr = rsi(closes, 14);
  const atrArr = atr(highs, lows, closes, 14);
  const e200   = ema(closes, Math.min(200, closes.length))[i];
  const e21    = ema(closes, 21)[i];
  const { histogram: macdH } = macd(closes);

  const curRsi = rsiArr[i];
  const curAtr = atrArr[i];

  if (isNaN(curRsi) || isNaN(curAtr)) return [];
  if (curAtr / closes[i] < 0.001) return [];

  const c   = candles[i];
  const p   = candles[i - 1] || c;
  const p2  = candles[i - 2] || p;
  const mh  = isNaN(macdH[i])     ? 0 : macdH[i];
  const mhP = isNaN(macdH[i - 1]) ? 0 : macdH[i - 1];

  const signals: Signal[] = [];

  // ── LONG: RSI Oversold ────────────────────────────────────────────────────
  if (curRsi <= RSI_OS) {
    // Don't enter if massively below EMA200 (falling knife)
    const e200ok = isNaN(e200) || closes[i] > e200 * 0.95;
    if (e200ok) {
      const patterns: string[] = [];
      let patScore = 0;

      if (isHammer(c))                    { patterns.push('🔨 Hammer');             patScore += 7; }
      if (isBullishEngulfing(p, c))        { patterns.push('🟢 Bullish Engulfing'); patScore += 9; }
      if (isMorningStar(p2, p, c))         { patterns.push('🌅 Morning Star');       patScore += 10; }
      if (isBullishPinBar(c, curAtr))      { patterns.push('📍 Pin Bar');            patScore += 8; }
      if (isTweezerBottom(p, c, curAtr))   { patterns.push('Tweezer Bottom');        patScore += 6; }

      if (patterns.length > 0) {
        const tier: SignalTier =
          curRsi <= 25 ? 'GOLDEN' : curRsi <= 30 ? 'SILVER' : 'NORMAL';
        const base = tier === 'GOLDEN' ? 72 : tier === 'SILVER' ? 62 : 52;
        const macdFlip = mhP < 0 && mh > 0;
        const atEMA21  = !isNaN(e21) && lows[i] <= e21 * 1.015;

        let confScore = base
          + Math.floor(patScore / 2)
          + (macdFlip ? 8 : 0)
          + (atEMA21  ? 5 : 0);

        if (rrVal(closes[i], lows, i, curAtr) >= 3) confScore += 5;

        const confidence = Math.min(Math.round(confScore), 100);
        if (confidence >= 65) {
          const swingLow = Math.min(...lows.slice(Math.max(0, i - 14), i + 1));
          const sl       = swingLow - curAtr * 0.15;
          const slDist   = Math.abs(closes[i] - sl);

          if (slDist > 0 && slDist <= curAtr * 4) {
            const tp = closes[i] + slDist * 2.3;
            const rr = parseFloat((Math.abs(tp - closes[i]) / slDist).toFixed(2));

            if (rr >= MIN_RR) {
              const sig: Signal = {
                id: uuidv4(), pair, timeframe,
                type: 'LONG', tier, confidence,
                entry:         parseFloat(closes[i].toFixed(8)),
                stopLoss:      parseFloat(sl.toFixed(8)),
                takeProfit:    parseFloat(tp.toFixed(8)),
                riskReward:    rr,
                trailActivate: parseFloat((closes[i] + TRAIL_ACT_R * slDist).toFixed(8)),
                trailDistance: parseFloat((TRAIL_DST_R * slDist).toFixed(8)),
                reasons: [
                  `${tier === 'GOLDEN' ? '🏆' : tier === 'SILVER' ? '🥈' : '⚡'} BUY — RSI oversold (${curRsi.toFixed(0)})`,
                  ...patterns.slice(0, 2),
                  `R:R 1:${rr}`,
                  `🔁 RSI Confluence · ${timeframe}`,
                ],
                indicators: {
                  rsi: parseFloat(curRsi.toFixed(2)),
                  rsi_4h: null, rsi_1d: null, adx: 20,
                  emaStack: '', macdCross: macdFlip,
                  patterns, fvg: null,
                  patternScore: patScore, fvgScore: 0, structScore: 0, mlScore: 0,
                  setupType: 'RSI_OVERSOLD', slope: 0,
                },
                timestamp: Date.now(),
                candleTime: candles[i].time,
                status: 'PENDING',
              };
              const { approved, score } = isMLApproved(sig);
              sig.indicators.mlScore = score;
              if (approved) signals.push(sig);
            }
          }
        }
      }
    }
  }

  // ── SHORT: RSI Overbought ─────────────────────────────────────────────────
  if (curRsi >= RSI_OB) {
    const e200ok = isNaN(e200) || closes[i] < e200 * 1.05;
    if (e200ok) {
      const patterns: string[] = [];
      let patScore = 0;

      if (isShootingStar(c))              { patterns.push('🔴 Shooting Star');      patScore += 8; }
      if (isBearishEngulfing(p, c))        { patterns.push('🔴 Bearish Engulfing'); patScore += 9; }
      if (isEveningStar(p2, p, c))         { patterns.push('🌆 Evening Star');       patScore += 10; }
      if (isHangingMan(c))                 { patterns.push('🔴 Hanging Man');        patScore += 7; }
      if (isBearishHarami(p, c))           { patterns.push('Bearish Harami');        patScore += 6; }

      if (patterns.length > 0) {
        const tier: SignalTier =
          curRsi >= 75 ? 'GOLDEN' : curRsi >= 70 ? 'SILVER' : 'NORMAL';
        const base = tier === 'GOLDEN' ? 72 : tier === 'SILVER' ? 62 : 52;
        const macdTurn = mh < mhP && mh < 0;
        const atEMA21  = !isNaN(e21) && highs[i] >= e21 * 0.985;

        let confScore = base
          + Math.floor(patScore / 2)
          + (macdTurn ? 8 : 0)
          + (atEMA21  ? 5 : 0);

        const confidence = Math.min(Math.round(confScore), 100);
        if (confidence >= 65) {
          const swingHigh = Math.max(...highs.slice(Math.max(0, i - 14), i + 1));
          const sl        = swingHigh + curAtr * 0.15;
          const slDist    = Math.abs(sl - closes[i]);

          if (slDist > 0 && slDist <= curAtr * 4) {
            const tp = closes[i] - slDist * 2.3;
            const rr = parseFloat((Math.abs(closes[i] - tp) / slDist).toFixed(2));

            if (rr >= MIN_RR && tp > 0) {
              const sig: Signal = {
                id: uuidv4(), pair, timeframe,
                type: 'SHORT', tier, confidence,
                entry:         parseFloat(closes[i].toFixed(8)),
                stopLoss:      parseFloat(sl.toFixed(8)),
                takeProfit:    parseFloat(tp.toFixed(8)),
                riskReward:    rr,
                trailActivate: parseFloat((closes[i] - TRAIL_ACT_R * slDist).toFixed(8)),
                trailDistance: parseFloat((TRAIL_DST_R * slDist).toFixed(8)),
                reasons: [
                  `${tier === 'GOLDEN' ? '🏆' : tier === 'SILVER' ? '🥈' : '⚡'} SHORT — RSI overbought (${curRsi.toFixed(0)})`,
                  ...patterns.slice(0, 2),
                  `R:R 1:${rr}`,
                  `🔁 RSI Confluence · ${timeframe}`,
                ],
                indicators: {
                  rsi: parseFloat(curRsi.toFixed(2)),
                  rsi_4h: null, rsi_1d: null, adx: 20,
                  emaStack: '', macdCross: macdTurn,
                  patterns, fvg: null,
                  patternScore: patScore, fvgScore: 0, structScore: 0, mlScore: 0,
                  setupType: 'RSI_OVERBOUGHT', slope: 0,
                },
                timestamp: Date.now(),
                candleTime: candles[i].time,
                status: 'PENDING',
              };
              const { approved, score } = isMLApproved(sig);
              sig.indicators.mlScore = score;
              if (approved) signals.push(sig);
            }
          }
        }
      }
    }
  }

  return signals;
}

// Helper: estimate R:R quality from recent swing
function rrVal(close: number, lows: number[], i: number, atr: number): number {
  const swingLow = Math.min(...lows.slice(Math.max(0, i - 14), i + 1));
  const slDist   = Math.abs(close - (swingLow - atr * 0.15));
  if (slDist <= 0) return 0;
  return Math.abs(close + slDist * 2.3 - close) / slDist;
}
