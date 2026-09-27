// ─── Shared Types ─────────────────────────────────────────────────────────────

export interface Candle {
  time:   number;   // unix seconds
  open:   number;
  high:   number;
  low:    number;
  close:  number;
  volume: number;
}

export type SignalType = 'LONG' | 'SHORT';
export type SignalTier = 'GOLDEN' | 'SILVER' | 'NORMAL';
export type SignalStatus = 'PENDING' | 'WIN' | 'LOSS' | 'EXPIRED' | 'OPEN';
export type Timeframe = '15m' | '30m' | '4h' | '6h';

export interface SignalIndicators {
  rsi:          number;
  rsi_4h:       number | null;
  rsi_1d:       number | null;
  emaStack:     string;
  macdCross:    boolean;
  patterns:     string[];
  fvg:          string | null;
  patternScore: number;
  fvgScore:     number;
  structScore:  number;
}

export interface Signal {
  id:             string;
  pair:           string;
  timeframe:      Timeframe;
  type:           SignalType;
  tier:           SignalTier;
  confidence:     number;
  entry:          number;
  stopLoss:       number;
  takeProfit:     number;
  riskReward:     number;
  trailActivate:  number;
  trailDistance:  number;
  reasons:        string[];
  indicators:     SignalIndicators;
  timestamp:      number;   // ms
  candleTime:     number;   // unix seconds
  status:         SignalStatus;
}

export interface SignalOutcome {
  signal:      Signal;
  status:      SignalStatus;
  closedAt:    number | null;
  closePrice:  number | null;
  rrAchieved:  number | null;
}

export interface EngineStats {
  pairsMonitored: number;
  timeframes:     Timeframe[];
  candleStreams:  number;
  bootstrapped:  boolean;
}

export interface UserSettings {
  activePairs:          string[];
  activeTimeframes:     Timeframe[];
  confidenceThreshold:  number;
  notificationsEnabled: boolean;
  soundEnabled:         boolean;
  minTier:              SignalTier;
}

export const DEFAULT_TIMEFRAMES: Timeframe[] = ['15m', '30m', '4h', '6h'];

export const DEFAULT_SETTINGS: UserSettings = {
  activePairs:          [],   // populated from engine on first run
  activeTimeframes:     DEFAULT_TIMEFRAMES,
  confidenceThreshold:  60,
  notificationsEnabled: true,
  soundEnabled:         false,
  minTier:              'NORMAL',
};
