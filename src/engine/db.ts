/**
 * db.ts — SQLite database layer
 * Same schema as python-engine/signals.db
 */

import SQLite, { SQLiteDatabase } from 'react-native-sqlite-storage';
import type { Signal, SignalIndicators, SignalOutcome, SignalStatus } from '../shared/types';

SQLite.enablePromise(true);

let _db: SQLiteDatabase | null = null;

// ─── Init ─────────────────────────────────────────────────────────────────────
export async function initDb(): Promise<void> {
  _db = await SQLite.openDatabase({ name: 'signals.db', location: 'default' });
  await _db.executeSql(`
    CREATE TABLE IF NOT EXISTS signals (
      id             TEXT PRIMARY KEY,
      pair           TEXT NOT NULL,
      timeframe      TEXT NOT NULL,
      type           TEXT NOT NULL,
      tier           TEXT NOT NULL,
      confidence     INTEGER NOT NULL,
      entry          REAL NOT NULL,
      stop_loss      REAL NOT NULL,
      take_profit    REAL NOT NULL,
      risk_reward    REAL NOT NULL,
      trail_activate REAL,
      trail_distance REAL,
      reasons        TEXT,
      indicators     TEXT,
      timestamp      INTEGER NOT NULL,
      candle_time    INTEGER NOT NULL,
      status         TEXT DEFAULT 'PENDING',
      close_price    REAL,
      closed_at      INTEGER,
      rr_achieved    REAL,
      source         TEXT DEFAULT 'live'
    )
  `);
  await _db.executeSql(`
    CREATE INDEX IF NOT EXISTS idx_signals_timestamp ON signals (timestamp DESC)
  `);
  console.log('[DB] Initialized');
}

function getDb(): SQLiteDatabase {
  if (!_db) throw new Error('DB not initialized — call initDb() first');
  return _db;
}

// ─── Save signal ──────────────────────────────────────────────────────────────
export async function saveSignal(sig: Signal): Promise<void> {
  const db = getDb();
  await db.executeSql(`
    INSERT OR REPLACE INTO signals (
      id, pair, timeframe, type, tier, confidence,
      entry, stop_loss, take_profit, risk_reward,
      trail_activate, trail_distance,
      reasons, indicators, timestamp, candle_time, status, source
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `, [
    sig.id, sig.pair, sig.timeframe, sig.type, sig.tier, sig.confidence,
    sig.entry, sig.stopLoss, sig.takeProfit, sig.riskReward,
    sig.trailActivate, sig.trailDistance,
    JSON.stringify(sig.reasons),
    JSON.stringify(sig.indicators),
    sig.timestamp, sig.candleTime, sig.status, 'live',
  ]);
}

// ─── Get recent signals ───────────────────────────────────────────────────────
export async function getRecentSignals(limit = 50): Promise<Signal[]> {
  const db = getDb();
  const [res] = await db.executeSql(
    `SELECT * FROM signals ORDER BY timestamp DESC LIMIT ?`, [limit],
  );
  const signals: Signal[] = [];
  for (let i = 0; i < res.rows.length; i++) {
    const r = res.rows.item(i);
    signals.push(rowToSignal(r));
  }
  return signals;
}

// ─── Get pending signals (for outcome tracking) ───────────────────────────────
export async function getPendingSignals(): Promise<Signal[]> {
  const db = getDb();
  const [res] = await db.executeSql(
    `SELECT * FROM signals WHERE status = 'PENDING' ORDER BY timestamp DESC`,
  );
  const signals: Signal[] = [];
  for (let i = 0; i < res.rows.length; i++) {
    signals.push(rowToSignal(res.rows.item(i)));
  }
  return signals;
}

// ─── Update signal outcome ────────────────────────────────────────────────────
export async function updateSignalOutcome(
  id: string,
  status: SignalStatus,
  closePrice: number,
  closedAt: number,
  rrAchieved: number,
): Promise<void> {
  const db = getDb();
  await db.executeSql(`
    UPDATE signals
    SET status=?, close_price=?, closed_at=?, rr_achieved=?
    WHERE id=?
  `, [status, closePrice, closedAt, rrAchieved, id]);
}

// ─── Performance stats ────────────────────────────────────────────────────────
export async function getPerformanceStats(): Promise<{
  total: number; wins: number; losses: number;
  winRate: number; avgRrWin: number; profitFactor: number;
  expectancy: number; totalR: number;
  recentOutcomes: SignalOutcome[];
}> {
  const db = getDb();

  const [res] = await db.executeSql(`
    SELECT
      COUNT(*) as total,
      SUM(CASE WHEN status='WIN'  THEN 1 ELSE 0 END) as wins,
      SUM(CASE WHEN status='LOSS' THEN 1 ELSE 0 END) as losses,
      AVG(CASE WHEN status='WIN'  THEN rr_achieved END) as avg_rr_win,
      AVG(CASE WHEN status='LOSS' THEN ABS(rr_achieved) END) as avg_rr_loss,
      SUM(CASE WHEN status='WIN'  THEN rr_achieved ELSE -1 END) as total_r
    FROM signals WHERE status IN ('WIN','LOSS')
  `);
  const row = res.rows.item(0);
  const total  = row.total  ?? 0;
  const wins   = row.wins   ?? 0;
  const losses = row.losses ?? 0;
  const avgRrWin  = row.avg_rr_win  ?? 0;
  const avgRrLoss = row.avg_rr_loss ?? 1;
  const totalR    = row.total_r     ?? 0;
  const winRate   = total > 0 ? (wins / (wins + losses)) * 100 : 0;
  const pf        = losses > 0 ? (wins * avgRrWin) / (losses * avgRrLoss) : wins > 0 ? 99 : 0;
  const expectancy= (winRate/100 * avgRrWin) - ((1 - winRate/100) * avgRrLoss);

  // Recent resolved outcomes
  const [resRecent] = await db.executeSql(`
    SELECT * FROM signals
    WHERE status IN ('WIN','LOSS')
    ORDER BY closed_at DESC LIMIT 20
  `);
  const recentOutcomes: SignalOutcome[] = [];
  for (let i = 0; i < resRecent.rows.length; i++) {
    const r = resRecent.rows.item(i);
    recentOutcomes.push({
      signal:     rowToSignal(r),
      status:     r.status,
      closedAt:   r.closed_at,
      closePrice: r.close_price,
      rrAchieved: r.rr_achieved,
    });
  }

  return { total: wins + losses, wins, losses, winRate, avgRrWin, profitFactor: pf, expectancy, totalR, recentOutcomes };
}

// ─── Check if signal ID already exists (dedup) ────────────────────────────────
export async function signalExists(id: string): Promise<boolean> {
  const db = getDb();
  const [res] = await db.executeSql(`SELECT id FROM signals WHERE id=? LIMIT 1`, [id]);
  return res.rows.length > 0;
}

// ─── Check duplicate by pair+tf+candleTime ────────────────────────────────────
export async function isDuplicateSignal(pair: string, timeframe: string, candleTime: number): Promise<boolean> {
  const db = getDb();
  const window = 3600; // within 1 hour
  const [res] = await db.executeSql(`
    SELECT id FROM signals
    WHERE pair=? AND timeframe=? AND ABS(candle_time - ?) < ?
    LIMIT 1
  `, [pair, timeframe, candleTime, window]);
  return res.rows.length > 0;
}

// ─── Clear old signals (keep last 200) ───────────────────────────────────────
export async function pruneOldSignals(): Promise<void> {
  const db = getDb();
  await db.executeSql(`
    DELETE FROM signals WHERE id NOT IN (
      SELECT id FROM signals ORDER BY timestamp DESC LIMIT 200
    )
  `);
}

const EMPTY_INDICATORS: SignalIndicators = {
  rsi: 0, rsi_4h: null, rsi_1d: null, emaStack: '',
  macdCross: false, patterns: [], fvg: null,
  patternScore: 0, fvgScore: 0, structScore: 0,
};

// ─── Row → Signal ─────────────────────────────────────────────────────────────
function rowToSignal(r: any): Signal {
  return {
    id:            r.id,
    pair:          r.pair,
    timeframe:     r.timeframe,
    type:          r.type,
    tier:          r.tier,
    confidence:    r.confidence,
    entry:         r.entry,
    stopLoss:      r.stop_loss,
    takeProfit:    r.take_profit,
    riskReward:    r.risk_reward,
    trailActivate: r.trail_activate,
    trailDistance: r.trail_distance,
    reasons:       tryParse<string[]>(r.reasons, []),
    indicators:    tryParse<SignalIndicators>(r.indicators, EMPTY_INDICATORS),
    timestamp:     r.timestamp,
    candleTime:    r.candle_time,
    status:        r.status,
  };
}

function tryParse<T>(json: string | null, fallback: T): T {
  try { return json ? JSON.parse(json) as T : fallback; }
  catch { return fallback; }
}
