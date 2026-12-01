// ─── Candle ───────────────────────────────────────────────────────────────────
export interface Candle {
  time:   number;   // unix seconds
  open:   number;
  high:   number;
  low:    number;
  close:  number;
  volume: number;
}

// ─── Signal ───────────────────────────────────────────────────────────────────
export type Timeframe  = '15m' | '30m' | '1h' | '4h' | '6h';
export type SignalType = 'LONG' | 'SHORT';
export type SignalTier = 'NORMAL' | 'SILVER' | 'GOLDEN';
export type SignalStatus = 'PENDING' | 'WIN' | 'LOSS' | 'EXPIRED';

export interface Signal {
  id:            string;
  pair:          string;
  timeframe:     Timeframe;
  type:          SignalType;
  tier:          SignalTier;
  confidence:    number;
  entry:         number;
  stopLoss:      number;
  takeProfit:    number;
  riskReward:    number;
  trailActivate: number;
  trailDistance: number;
  reasons:       string[];
  indicators: {
    rsi:          number;
    rsi_4h:       number | null;
    rsi_1d:       number | null;
    adx:          number;
    emaStack:     string;
    macdCross:    boolean;
    patterns:     string[];
    fvg:          string | null;
    patternScore: number;
    fvgScore:     number;
    structScore:  number;
    mlScore:      number;
    setupType:    string;
    slope:        number;
  };
  timestamp:  number;
  candleTime: number;
  status:     SignalStatus;
  closePrice?: number;
  closedAt?:   number;
  rrAchieved?: number;
}

// ─── Engine Status ────────────────────────────────────────────────────────────
export interface EngineStatus {
  connected:    boolean;
  bootstrapped: boolean;
  pairs:        number;
  streams:      number;
  mode:         'LONG' | 'SHORT';
  marketTrend:  'bullish' | 'bearish';
  btcPrice:     number;
  lastUpdate:   number;
}

// ─── Market Regime ────────────────────────────────────────────────────────────
export type MarketRegime =
  | 'TRENDING_BULL'
  | 'RECOVERING'
  | 'RANGING'
  | 'WEAKENING'
  | 'TRENDING_BEAR'
  | 'UNKNOWN';

export interface MarketPulse {
  regime:        MarketRegime;
  regimeLabel:   string;
  regimeEmoji:   string;
  regimeColor:   string;
  confidence:    number;
  signalBias:    'LONG' | 'SHORT' | 'NEUTRAL';
  whatItMeans:   string;
  bullish:       boolean;
  btcPrice:      number;
  indicators: {
    rsi4h:        number;
    adx:          number;
    ema200Slope:  number;
    macdHist:     number;
    pctVsEma20:   number;
    pctVsEma50:   number;
  };
  scores: Partial<Record<MarketRegime, number>>;
}

// ─── Near Signal ─────────────────────────────────────────────────────────────
export interface NearSignalPair {
  pair:        string;
  timeframe:   Timeframe;
  type:        SignalType;
  score:       number;
  price:       number;
  priceStr:    string;
  rsi:         number;
  adx:         number;
  pctToEma21:  number;
  slope:       number;
  reasons:     string[];
}

// ─── Performance ──────────────────────────────────────────────────────────────
export interface PerformanceStats {
  total:        number;
  wins:         number;
  losses:       number;
  pending:      number;
  expired:      number;
  winRate:      number;
  profitFactor: number;
  totalR:       number;
  avgRRWin:     number;
  avgRRLoss:    number;
  byPair:       Record<string, { wins: number; losses: number; winRate: number }>;
  byTimeframe:  Record<string, { wins: number; losses: number; winRate: number }>;
  byTier:       Record<string, { wins: number; losses: number; winRate: number }>;
  equityCurve:  { date: string; cumR: number }[];
}

// ─── Settings ─────────────────────────────────────────────────────────────────
export interface AppSettings {
  confidenceThreshold: number;      // 65-90
  enableNotifications: boolean;
  enableSound:         boolean;
  scanTimeframes:      Timeframe[];
  maxSignalsPerDay:    number;
  enableLong:          boolean;
  enableShort:         boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  confidenceThreshold: 70,
  enableNotifications: true,
  enableSound:         true,
  scanTimeframes:      ['4h', '6h'],
  maxSignalsPerDay:    10,
  enableLong:          true,
  enableShort:         true,
};
