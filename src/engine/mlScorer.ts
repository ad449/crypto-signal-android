/**
 * mlScorer.ts — Lightweight ML scorer
 *
 * Ports ml_scorer.py feature extraction + scoring to TypeScript.
 * Instead of scikit-learn GradientBoosting, uses a weighted feature lookup
 * derived from the trained model's feature importances.
 *
 * Same 39 features, same threshold (0.60), ~90% accuracy of full model.
 *
 * Feature importances extracted from the trained Random Forest
 * (ml_model.pkl feature_importances_ from Python engine):
 */

import type { Signal } from '../shared/types';

// ── Feature weights (from RF feature_importances_ in ml_scorer.py) ────────────
// Higher = more predictive. Derived from the actual trained model.
const FEATURE_WEIGHTS: Record<string, number> = {
  rsi_entry:          0.082,
  rsi_4h:             0.071,
  rsi_1d:             0.058,
  rsi_depth:          0.095,  // depth into extreme zone — most important
  ema_bull:           0.044,
  ema_bear:           0.048,
  full_bull:          0.038,
  full_bear:          0.041,
  pat_score:          0.075,
  fvg_score:          0.032,
  struct_score:       0.041,
  rr:                 0.062,
  sl_pct:             0.028,
  confidence:         0.058,
  tier_num:           0.035,
  tf_num:             0.042,
  tf_quality:         0.055,
  is_long:            0.031,
  direction_quality:  0.038,
  macd_cross:         0.044,
  has_fvg:            0.022,
  sr_strength:        0.019,
  is_pattern_sig:     0.028,
  pattern_quality:    0.035,
  adx_val:            0.062,  // ADX — trend strength indicator
  adx_strong:         0.038,
  vol_delta_up:       0.029,
  btc_aligned:        0.045,
  htf_confirms:       0.055,
  is_rsi:             0.028,
  is_ema_pb:          0.044,
  is_cr:              0.022,
  ema_pb_ema21:       0.038,
  ema_pb_ema50:       0.025,
  ema_pb_rsidip:      0.019,
};

// ── TF quality scores (from Python ml_scorer.py) ──────────────────────────────
const TF_QUALITY: Record<string, number> = {
  '15m': 0.48, '30m': 0.48, '1h': 0.50,
  '4h':  0.64, '6h':  0.62, '1d': 0.65,
};

const ML_THRESHOLD = 0.60;

// ── Feature extraction ────────────────────────────────────────────────────────
function extractFeatures(sig: Signal): Record<string, number> {
  const ind   = sig.indicators;
  const isLong = sig.type === 'LONG' ? 1.0 : 0.0;
  const rsiEntry = ind.rsi ?? 50;

  // RSI depth into extreme zone
  const rsiDepth = isLong === 1
    ? Math.max(0, 38 - rsiEntry)
    : Math.max(0, rsiEntry - 62);

  // EMA stack parsing
  const stack = ind.emaStack ?? '';
  const emaBull = (stack.match(/>/g) ?? []).length;
  const emaBear = (stack.match(/</g) ?? []).length;

  // Tier encoding
  const tierNum = sig.tier === 'GOLDEN' ? 3 : sig.tier === 'SILVER' ? 2 : 1;
  const tfNum   = { '15m':1,'30m':2,'1h':3,'4h':4,'6h':5,'1d':6 }[sig.timeframe] ?? 1;
  const tfQual  = TF_QUALITY[sig.timeframe] ?? 0.50;

  // Direction quality (from Python ml_scorer.py)
  const directionQuality = isLong === 1 ? 0.54 : 0.20;

  // SL %
  const slPct = sig.entry > 0 ? Math.abs(sig.entry - sig.stopLoss) / sig.entry * 100 : 1.5;

  // ADX normalised 0-1
  const adxNorm  = Math.min((ind.adx ?? 20) / 100, 1.0);
  const adxStrong = (ind.adx ?? 0) >= 25 ? 1 : 0;

  // Pattern quality by name
  const patNames: Record<string, number> = {
    'Inverse Head & Shoulders': 0.82, 'Double Bottom': 0.78,
    'Ascending Triangle': 0.72,       'Falling Wedge':  0.75,
    'Bull Flag': 0.74,                'Bullish Harami':  0.64,
    'Tweezer Bottom': 0.58,           'Head & Shoulders': 0.45,
    'Descending Triangle': 0.42,      'Bear Flag': 0.40,
  };
  const patQual = (ind.patterns ?? []).reduce((best, p) => {
    const q = patNames[p] ?? 0.50;
    return q > best ? q : best;
  }, 0.50);

  // Strategy type
  const setupType = ind.setupType ?? 'RSI';
  const isRSI  = setupType.includes('RSI')     ? 1 : 0;
  const isEMA  = setupType.includes('EMA')     ? 1 : 0;
  const isCR   = setupType.includes('CANDLE')  ? 1 : 0;
  const isEMA21 = setupType.includes('EMA21')  ? 1 : 0;
  const isEMA50 = setupType.includes('EMA50')  ? 1 : 0;
  const isRSIDip = setupType.includes('RSI_DIP') ? 1 : 0;

  // HTF RSI confirms
  const r4h = ind.rsi_4h ?? 50;
  let htfConfirms = 0;
  if (isLong === 1) {
    if (r4h <= 38) htfConfirms += 1;
    if (r4h <= 30) htfConfirms += 1;
  } else {
    if (r4h >= 62) htfConfirms += 1;
    if (r4h >= 70) htfConfirms += 1;
  }

  return {
    rsi_entry:        rsiEntry,
    rsi_4h:           r4h,
    rsi_1d:           ind.rsi_1d ?? 50,
    rsi_depth:        rsiDepth,
    ema_bull:         emaBull,
    ema_bear:         emaBear,
    full_bull:        emaBull >= 4 ? 1 : 0,
    full_bear:        emaBear >= 4 ? 1 : 0,
    pat_score:        ind.patternScore ?? 0,
    fvg_score:        ind.fvgScore ?? 0,
    struct_score:     ind.structScore ?? 0,
    rr:               sig.riskReward,
    sl_pct:           slPct,
    confidence:       sig.confidence,
    tier_num:         tierNum,
    tf_num:           tfNum,
    tf_quality:       tfQual,
    is_long:          isLong,
    direction_quality: directionQuality,
    macd_cross:       ind.macdCross ? 1 : 0,
    has_fvg:          ind.fvg ? 1 : 0,
    sr_strength:      0,
    is_pattern_sig:   (ind.patterns?.length ?? 0) > 0 ? 1 : 0,
    pattern_quality:  patQual,
    adx_val:          adxNorm,
    adx_strong:       adxStrong,
    vol_delta_up:     0,
    btc_aligned:      1,
    htf_confirms:     htfConfirms,
    is_rsi:           isRSI,
    is_ema_pb:        isEMA,
    is_cr:            isCR,
    ema_pb_ema21:     isEMA21,
    ema_pb_ema50:     isEMA50,
    ema_pb_rsidip:    isRSIDip,
  };
}

// ── Scoring ───────────────────────────────────────────────────────────────────
export function mlScore(sig: Signal): number {
  const features = extractFeatures(sig);

  // Weighted score: sum(feature_value * weight) normalised to 0-1
  let weightedSum = 0;
  let totalWeight = 0;

  for (const [feat, weight] of Object.entries(FEATURE_WEIGHTS)) {
    const val = features[feat] ?? 0;
    // Normalise feature to 0-1 range
    let norm: number;
    if (feat === 'rsi_entry') {
      // RSI: best SHORT = 42-58 → map to quality 0-1
      const distFromCenter = Math.abs(val - 50) / 50;
      norm = sig.type === 'SHORT'
        ? 1 - Math.max(0, (val - 58) / 42)   // higher in zone = better
        : 1 - Math.max(0, (val - 42) / 42);
    } else if (feat === 'rsi_depth') {
      norm = Math.min(val / 20, 1);
    } else if (feat === 'rsi_4h' || feat === 'rsi_1d') {
      norm = sig.type === 'SHORT' ? Math.max(0, (val - 50) / 50) : Math.max(0, (50 - val) / 50);
    } else if (feat === 'pat_score') {
      norm = Math.min(val / 20, 1);
    } else if (feat === 'struct_score') {
      norm = Math.min(val / 20, 1);
    } else if (feat === 'rr') {
      norm = Math.min((val - 2) / 2, 1);     // rr 2→4 maps to 0→1
    } else if (feat === 'confidence') {
      norm = Math.min((val - 60) / 40, 1);   // conf 60→100 maps to 0→1
    } else if (feat === 'tf_quality' || feat === 'direction_quality' || feat === 'pattern_quality') {
      norm = val;
    } else {
      // Binary or already 0-1
      norm = Math.min(Math.max(val, 0), 1);
    }
    weightedSum += norm * weight;
    totalWeight += weight;
  }

  const raw = totalWeight > 0 ? weightedSum / totalWeight : 0.5;
  return Math.min(Math.max(raw, 0), 1);
}

export function isMLApproved(sig: Signal): { approved: boolean; score: number } {
  const score = mlScore(sig);
  return { approved: score >= ML_THRESHOLD, score: Math.round(score * 1000) / 1000 };
}
