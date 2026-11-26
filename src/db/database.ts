/**
 * database.ts — SQLite database (signals + candle cache)
 * Uses expo-sqlite for on-device storage.
 * Ports db.py candle_cache logic for instant cold-start.
 */

import * as SQLite from 'expo-sqlite/legacy';
import type { Signal, Candle } from '../shared/types';

let _db: SQLite.SQLiteDatabase | null = null;

export async function openDB(): Promise<SQLite.SQLiteDatabase> {
  if (_db) return _db;
  _db = await SQLite.openDatabaseAsync('crypto_signal_pro.db');
  await initSchema(_db);
  return _db;
}

async function initSchema(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS signals (
      id           TEXT PRIMARY KEY,
      pair         TEXT NOT NULL,
      timeframe    TEXT NOT NULL,
      type         TEXT NOT NULL,
      tier         TEXT NOT NULL,
      confidence   INTEGER NOT NULL,
      entry        REAL NOT NULL,
      stop_loss    REAL NOT NULL,
      take_profit  REAL NOT NULL,
      risk_reward  REAL NOT NULL,
      trail_activate REAL,
      trail_distance REAL,
      reasons      TEXT NOT NULL,
      indicators   TEXT NOT NULL,
      timestamp    INTEGER NOT NULL,
      candle_time  INTEGER NOT NULL,
      status       TEXT DEFAULT 'PENDING',
      close_price  REAL,
      closed_at    INTEGER,
      rr_achieved  REAL
    );

    CREATE INDEX IF NOT EXISTS idx_signals_status    ON signals(status);
    CREATE INDEX IF NOT EXISTS idx_signals_timestamp ON signals(timestamp);
    CREATE INDEX IF NOT EXISTS idx_signals_pair      ON signals(pair, timeframe);

    CREATE TABLE IF NOT EXISTS candle_cache (
      key        TEXT PRIMARY KEY,
      data       TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);
}

// ── Signals ───────────────────────────────────────────────────────────────────

export async function saveSignal(sig: Signal): Promise<void> {
  const db = await openDB();
  // Dedup check
  const existing = await db.getFirstAsync<{ id: string }>(
    `SELECT id FROM signals WHERE pair=? AND timeframe=? AND type=? AND status='PENDING' AND ABS(candle_time - ?) < ?`,
    [sig.pair, sig.timeframe, sig.type, sig.candleTime, 5 * 3600],
  );
  if (existing) return;

  await db.runAsync(
    `INSERT OR REPLACE INTO signals
     (id,pair,timeframe,type,tier,confidence,entry,stop_loss,take_profit,risk_reward,
      trail_activate,trail_distance,reasons,indicators,timestamp,candle_time,status)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      sig.id, sig.pair, sig.timeframe, sig.type, sig.tier, sig.confidence,
      sig.entry, sig.stopLoss, sig.takeProfit, sig.riskReward,
      sig.trailActivate, sig.trailDistance,
      JSON.stringify(sig.reasons), JSON.stringify(sig.indicators),
      sig.timestamp, sig.candleTime, 'PENDING',
    ],
  );
}

export async function getRecentSignals(limit = 50): Promise<Signal[]> {
  const db = await openDB();
  const rows = await db.getAllAsync<any>(
    `SELECT * FROM signals WHERE confidence >= 65 ORDER BY timestamp DESC LIMIT ?`, [limit],
  );
  return rows.map(rowToSignal);
}

export async function getPendingSignals(): Promise<Signal[]> {
  const db = await openDB();
  const rows = await db.getAllAsync<any>(`SELECT * FROM signals WHERE status='PENDING' ORDER BY timestamp DESC`);
  return rows.map(rowToSignal);
}

export async function updateSignalOutcome(id: string, status: string, closePrice: number, rrAchieved: number): Promise<void> {
  const db = await openDB();
  await db.runAsync(
    `UPDATE signals SET status=?, close_price=?, closed_at=?, rr_achieved=? WHERE id=?`,
    [status, closePrice, Date.now(), rrAchieved, id],
  );
}

function rowToSignal(r: any): Signal {
  let reasons: string[] = [];
  let indicators: any = {};
  try { reasons = JSON.parse(r.reasons); } catch {}
  try { indicators = JSON.parse(r.indicators); } catch {}
  return {
    id: r.id, pair: r.pair, timeframe: r.timeframe,
    type: r.type, tier: r.tier, confidence: r.confidence,
    entry: r.entry, stopLoss: r.stop_loss, takeProfit: r.take_profit,
    riskReward: r.risk_reward, trailActivate: r.trail_activate ?? 0,
    trailDistance: r.trail_distance ?? 0, reasons, indicators,
    timestamp: r.timestamp, candleTime: r.candle_time,
    status: r.status, closePrice: r.close_price ?? undefined,
    closedAt: r.closed_at ?? undefined, rrAchieved: r.rr_achieved ?? undefined,
  };
}

// ── Performance stats ─────────────────────────────────────────────────────────

export async function getPerformanceStats() {
  const db = await openDB();
  const resolved = await db.getAllAsync<any>(
    `SELECT * FROM signals WHERE status IN ('WIN','LOSS','EXPIRED') AND confidence >= 65 ORDER BY timestamp DESC`,
  );
  const pending = await db.getAllAsync<any>(
    `SELECT * FROM signals WHERE status='PENDING' AND confidence >= 65 ORDER BY timestamp DESC`,
  );

  const wins   = resolved.filter((r: any) => r.status === 'WIN');
  const losses = resolved.filter((r: any) => r.status === 'LOSS');
  const total  = resolved.length;
  const winRate = total > 0 ? Math.round(wins.length / total * 100 * 10) / 10 : 0;

  const totalRWon  = wins.reduce((s: number, r: any) => s + (r.rr_achieved ?? 0), 0);
  const totalRLost = Math.abs(losses.reduce((s: number, r: any) => s + (r.rr_achieved ?? 0), 0));
  const profitFactor = totalRLost > 0 ? Math.round(totalRWon / totalRLost * 100) / 100 : (totalRWon > 0 ? 99 : 0);

  // Equity curve
  const allResolved = [...resolved].sort((a: any, b: any) => a.timestamp - b.timestamp);
  let cumR = 0;
  const equityCurve = allResolved.map((r: any) => {
    cumR += r.rr_achieved ?? 0;
    return { date: new Date(r.timestamp).toLocaleDateString(), cumR: Math.round(cumR * 100) / 100 };
  });

  // By pair / TF / tier
  const byPair: any = {}; const byTF: any = {}; const byTier: any = {};
  for (const r of resolved) {
    const isWin = r.status === 'WIN';
    for (const [map, key] of [[byPair, r.pair], [byTF, r.timeframe], [byTier, r.tier]] as any[]) {
      if (!map[key]) map[key] = { wins: 0, losses: 0, winRate: 0 };
      if (isWin) map[key].wins++; else map[key].losses++;
      const t = map[key].wins + map[key].losses;
      map[key].winRate = t > 0 ? Math.round(map[key].wins / t * 100) : 0;
    }
  }

  return {
    total, wins: wins.length, losses: losses.length,
    pending: pending.length, expired: resolved.filter((r: any) => r.status === 'EXPIRED').length,
    winRate, profitFactor, totalR: Math.round((totalRWon - totalRLost) * 100) / 100,
    avgRRWin:  wins.length > 0  ? Math.round(totalRWon / wins.length * 100) / 100  : 0,
    avgRRLoss: losses.length > 0 ? Math.round(totalRLost / losses.length * 100) / 100 : 0,
    byPair, byTimeframe: byTF, byTier, equityCurve,
  };
}

// ── Candle Cache (smart bootstrap — instant cold start) ───────────────────────

export async function saveCandleCache(candleStore: Map<string, Candle[]>): Promise<number> {
  const db = await openDB();
  const now = Math.floor(Date.now() / 1000);
  let saved = 0;
  const entries: [string, string, number][] = [];
  for (const [key, candles] of candleStore.entries()) {
    if (candles.length === 0) continue;
    entries.push([key, JSON.stringify(candles), now]);
    saved++;
  }
  // Batch insert
  for (const [key, data, ts] of entries) {
    await db.runAsync(
      `INSERT OR REPLACE INTO candle_cache (key, data, updated_at) VALUES (?,?,?)`,
      [key, data, ts],
    );
  }
  return saved;
}

export async function loadCandleCache(): Promise<Map<string, Candle[]>> {
  const db = await openDB();
  const rows = await db.getAllAsync<{ key: string; data: string }>(`SELECT key, data FROM candle_cache`);
  const store = new Map<string, Candle[]>();
  for (const row of rows) {
    try {
      const candles: Candle[] = JSON.parse(row.data);
      if (Array.isArray(candles) && candles.length > 0) store.set(row.key, candles);
    } catch { /* skip corrupt */ }
  }
  return store;
}

export async function getCacheStaleness(): Promise<Map<string, { lastTime: number; ageSecs: number; gapCandles: number; needsFull: boolean; tf: string }>> {
  const db = await openDB();
  const rows = await db.getAllAsync<{ key: string; data: string }>(`SELECT key, data FROM candle_cache`);
  const TF_SECS: Record<string, number> = { '15m':900,'30m':1800,'4h':14400,'6h':21600 };
  const TF_MAX:  Record<string, number> = { '15m':900,'30m':560,'4h':262,'6h':248 };
  const now  = Math.floor(Date.now() / 1000);
  const result = new Map<string, any>();

  for (const row of rows) {
    const tf = row.key.split('_').pop() ?? '4h';
    try {
      const candles: Candle[] = JSON.parse(row.data);
      if (!candles.length) continue;
      const lastTime = candles[candles.length - 1].time;
      const ageSecs  = now - lastTime;
      const tfSecs   = TF_SECS[tf] ?? 3600;
      const maxCnt   = TF_MAX[tf]  ?? 300;
      const gap      = Math.ceil(ageSecs / tfSecs) + 2;
      result.set(row.key, { lastTime, ageSecs, gapCandles: Math.min(gap, maxCnt), needsFull: gap >= maxCnt, tf });
    } catch {
      const maxCnt = TF_MAX[tf] ?? 300;
      result.set(row.key, { lastTime: 0, ageSecs: 999999, gapCandles: maxCnt, needsFull: true, tf });
    }
  }
  return result;
}

export async function clearCandleCache(): Promise<void> {
  const db = await openDB();
  await db.runAsync(`DELETE FROM candle_cache`);
}
