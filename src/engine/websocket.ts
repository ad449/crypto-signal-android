  /**
 * websocket.ts — Binance WebSocket engine with smart bootstrap
 * Connects directly to Binance — no server needed.
 * Loads candle cache from SQLite for instant cold start.
 */

import type { Candle, Signal, Timeframe, EngineStatus } from '../shared/types';
import { computeBullSignals } from './strategyBull';
import { computeBearSignals } from './strategyBear';
import { computeRSISignals } from './strategyRSI';
import { computeMTFShortSignals } from './strategyMTFShort';
import { computePumpExhaustionSignals } from './strategyPumpExhaustion';
import { computeVolumeSpikeSignals, clearVolumeSpikerCooldowns } from './strategyVolumeSpike';
import { computeBreakoutLongSignals, clearBreakoutLongCooldowns } from './strategyBreakoutLong';
import { ema, rsi, adx as calcAdx } from './indicators';
import { classifyMarket, invalidateCache as invalidateMarketCache } from './marketClassifier';
import { saveCandleCache, loadCandleCache, getCacheStaleness } from '../db/database';
import type { MarketPulse, NearSignalPair } from '../shared/types';

const BINANCE_REST    = 'https://api.binance.com/api/v3/klines';
const BINANCE_WS      = 'wss://stream.binance.com:9443/stream?streams=';
const MAX_STREAMS     = 200;
const MAX_CANDLES     = 950;
const RECONNECT_BASE  = 10_000;
const BOOTSTRAP_BATCH = 15;
const BOOTSTRAP_DELAY = 300;

const TF_LIMITS: Record<Timeframe, number> = { '15m': 500, '30m': 400, '1h': 500, '4h': 262, '6h': 248 };
const TIMEFRAMES: Timeframe[] = ['15m', '4h', '6h', '1h'];  // added 1h for MTF Short strategy

export type SignalCallback  = (sig: Signal) => void;
export type StatusCallback  = (s: EngineStatus) => void;

// Active pairs list (top liquid futures pairs)
export const DEFAULT_PAIRS = [
  'BTCUSDT','ETHUSDT','SOLUSDT','BNBUSDT','XRPUSDT','DOGEUSDT','ADAUSDT',
  'AVAXUSDT','LINKUSDT','DOTUSDT','LTCUSDT','NEARUSDT','ATOMUSDT','INJUSDT',
  'OPUSDT','ARBUSDT','SUIUSDT','APTUSDT','FILUSDT','AAVEUSDT','UNIUSDT',
  'RUNEUSDT','LDOUSDT','SEIUSDT','RENDERUSDT','FETUSDT','WLDUSDT','JUPUSDT',
  'STXUSDT','ORDIUSDT','PENDLEUSDT','GMXUSDT','SNXUSDT','CRVUSDT','COMPUSDT',
  'HBARUSDT','ICPUSDT','XLMUSDT','VETUSDT','TRXUSDT','THETAUSDT','GALAUSDT',
  'MANAUSDT','SANDUSDT','AXSUSDT','IMXUSDT','CAKEUSDT','CHZUSDT','TIAUSDT',
  'PYTHUSDT','ENAUSDT','WIFUSDT','ALGOUSDT','BANDUSDT','OGUSDT','ENJUSDT',
  'CFXUSDT','BIGTIMEUSDT','EDENUSDT','AEVOUSDT','2ZUSDT','ACEUSDT','CHIPUSDT',
];

export class BinanceEngine {
  private pairs:       string[]  = [];
  private candleStore: Map<string, Candle[]> = new Map();
  private seenIds:     Set<string> = new Set();
  private ws:          WebSocket | null = null;
  private reconnTimer: ReturnType<typeof setTimeout> | null = null;
  private saveTimer:   ReturnType<typeof setInterval> | null = null;
  private running      = false;
  private bootstrapped = false;
  private failCount    = 0;
  private btcBullish   = false;
  private btcPrice     = 0;
  private marketPulse: MarketPulse | null = null;

  private onSignal:  SignalCallback;
  private onStatus:  StatusCallback;

  constructor(onSignal: SignalCallback, onStatus: StatusCallback) {
    this.onSignal = onSignal;
    this.onStatus = onStatus;
  }

  // ── Public API ──────────────────────────────────────────────────────────────
  async start(pairs: string[] = DEFAULT_PAIRS): Promise<void> {
    this.pairs   = pairs;
    this.running = true;
    clearVolumeSpikerCooldowns();      // reset spike cooldowns on each start
    clearBreakoutLongCooldowns();     // reset breakout LONG cooldowns on each start
    this.emitStatus();
    await this.smartBootstrap();
    this.connectWs();
    // Periodic cache save every 15 min
    this.saveTimer = setInterval(() => this.persistCache(), 15 * 60 * 1000);
  }

  stop(): void {
    this.running = false;
    if (this.reconnTimer) clearTimeout(this.reconnTimer);
    if (this.saveTimer)   clearInterval(this.saveTimer);
    if (this.ws) { this.ws.close(); this.ws = null; }
    this.persistCache();
  }

  getCandles(pair: string, tf: Timeframe): Candle[] {
    return this.candleStore.get(`${pair}_${tf}`) ?? [];
  }

  getStatus(): EngineStatus {
    return {
      connected:    this.ws?.readyState === 1, // OPEN
      bootstrapped: this.bootstrapped,
      pairs:        this.pairs.length,
      streams:      this.candleStore.size,
      mode:         this.btcBullish ? 'LONG' : 'SHORT',
      marketTrend:  this.btcBullish ? 'bullish' : 'bearish',
      btcPrice:     this.btcPrice,
      lastUpdate:   Date.now(),
    };
  }

  getMarketPulse(): MarketPulse | null { return this.marketPulse; }

  getNearSignals(limit = 5): NearSignalPair[] {
    const results: NearSignalPair[] = [];
    for (const [key, candles] of this.candleStore.entries()) {
      if (candles.length < 60) continue;
      const parts = key.split('_');
      const tf    = parts.pop() as Timeframe;
      const pair  = parts.join('_');
      if (!TIMEFRAMES.includes(tf)) continue;
      if (['BUSD','USDC','TUSD','DAI'].some(s => pair.includes(s))) continue;

      try {
        const closes = candles.map(c => c.close);
        const highs  = candles.map(c => c.high);
        const lows   = candles.map(c => c.low);
        const i = candles.length - 1;

        const e20Arr = ema(closes, 20);
        const e21Arr = ema(closes, 21);
        const e50Arr = ema(closes, 50);
        const rsiArr = rsi(closes, 14);
        const adxArr = calcAdx(highs, lows, closes, 14);

        const e20 = e20Arr[i]; const e21 = e21Arr[i]; const e50 = e50Arr[i];
        const curRsi = rsiArr[i]; const curAdx = adxArr[i] ?? 0;
        if ([e20, e21, e50, curRsi].some(isNaN)) continue;

        const price = closes[i];
        const slope = i >= 5 && !isNaN(e20Arr[i-5]) ? (e20 - e20Arr[i-5]) / e20Arr[i-5] * 100 : 0;

        let score = 0; const reasons: string[] = [];
        const pct21 = (price - e21) / e21 * 100;

        if (!this.btcBullish) {
          // SHORT scoring
          if (42 <= curRsi && curRsi <= 58) {
            score += 35; reasons.push(`RSI ${curRsi.toFixed(0)} in zone`);
          }
          if (-1.0 <= pct21 && pct21 <= 2.0) {
            score += 40; reasons.push(`ON EMA21 (${pct21 >= 0 ? '+' : ''}${pct21.toFixed(1)}%)`);
          } else if (2.0 < pct21 && pct21 <= 4.0) {
            score += 20; reasons.push(`Near EMA21 (+${pct21.toFixed(1)}%)`);
          }
          if (price < e50) { score += 10; reasons.push('Below EMA50'); }
          if (-2.0 <= slope && slope <= -0.3) { score += 15; reasons.push(`Slope ${slope.toFixed(2)}%`); }
        } else {
          // LONG scoring
          const pct21Neg = -pct21;
          if (42 <= curRsi && curRsi <= 58) { score += 35; reasons.push(`RSI ${curRsi.toFixed(0)} in zone`); }
          if (-1.0 <= pct21Neg && pct21Neg <= 2.0) { score += 40; reasons.push(`ON EMA21`); }
          if (price > e50) { score += 10; reasons.push('Above EMA50'); }
          if (0.3 <= slope && slope <= 2.0) { score += 15; reasons.push(`Slope +${slope.toFixed(2)}%`); }
        }

        if (!isNaN(curAdx) && curAdx >= 25) { score += 10; reasons.push(`ADX ${curAdx.toFixed(0)}`); }

        if (score < 55) continue;

        const fmtPrice = price >= 1000 ? `$${price.toLocaleString('en-US',{maximumFractionDigits:0})}` :
                         price >= 1    ? `$${price.toFixed(3)}` : `$${price.toFixed(5)}`;

        results.push({
          pair, timeframe: tf,
          type: this.btcBullish ? 'LONG' : 'SHORT',
          score: Math.min(score, 100), price, priceStr: fmtPrice,
          rsi: parseFloat(curRsi.toFixed(1)), adx: parseFloat((curAdx || 0).toFixed(1)),
          pctToEma21: parseFloat(Math.abs(pct21).toFixed(2)),
          slope: parseFloat(slope.toFixed(3)), reasons: reasons.slice(0, 3),
        });
      } catch { continue; }
    }
    // Dedup by pair
    const seen = new Set<string>();
    return results
      .sort((a, b) => b.score - a.score)
      .filter(r => { if (seen.has(r.pair)) return false; seen.add(r.pair); return true; })
      .slice(0, limit);
  }

  // ── Smart Bootstrap ─────────────────────────────────────────────────────────
  private async smartBootstrap(): Promise<void> {
    console.log('[Engine] smart_bootstrap: loading candle cache…');
    const cached = await loadCandleCache();

    if (cached.size === 0) {
      console.log('[Engine] Cache empty — full bootstrap');
      await this.fullBootstrap();
    } else {
      cached.forEach((v, k) => this.candleStore.set(k, v));
      console.log(`[Engine] Loaded ${cached.size} streams from cache ✓`);

      const staleness = await getCacheStaleness();
      const fullFetch: [string, Timeframe, number][] = [];
      const gapFetch:  [string, Timeframe, number][] = [];

      for (const pair of this.pairs) {
        for (const tf of TIMEFRAMES) {
          const key   = `${pair}_${tf}`;
          const info  = staleness.get(key);
          const limit = TF_LIMITS[tf];
          if (!info)             fullFetch.push([pair, tf, limit]);
          else if (info.needsFull) fullFetch.push([pair, tf, limit]);
          else if (info.gapCandles > 2) gapFetch.push([pair, tf, info.gapCandles]);
        }
      }

      console.log(`[Engine] ${fullFetch.length} full re-fetch | ${gapFetch.length} gap-fill`);
      await this.fetchBatch([...fullFetch, ...gapFetch], cached.size > 0);
    }

    // Update BTC trend
    await this.updateBtcTrend();
    this.bootstrapped = true;
    console.log(`[Engine] Bootstrap done — ${this.candleStore.size} streams ready`);
    await this.persistCache();
    this.emitStatus();
  }

  private async fullBootstrap(): Promise<void> {
    const tasks: [string, Timeframe, number][] = [];
    for (const pair of this.pairs)
      for (const tf of TIMEFRAMES)
        tasks.push([pair, tf, TF_LIMITS[tf]]);
    await this.fetchBatch(tasks, false);
  }

  private async fetchBatch(tasks: [string, Timeframe, number][], isGap: boolean): Promise<void> {
    for (let i = 0; i < tasks.length; i += BOOTSTRAP_BATCH) {
      const batch = tasks.slice(i, i + BOOTSTRAP_BATCH);
      await Promise.all(batch.map(([pair, tf, limit]) => this.fetchCandles(pair, tf, limit, isGap)));
      if (i + BOOTSTRAP_BATCH < tasks.length) await sleep(BOOTSTRAP_DELAY);
    }
  }

  private async fetchCandles(pair: string, tf: Timeframe, limit: number, merge: boolean): Promise<void> {
    const url = `${BINANCE_REST}?symbol=${pair}&interval=${tf}&limit=${limit}`;
    try {
      const resp = await fetchWithTimeout(url, 10_000);
      const raw: any[][] = await resp.json();
      const candles: Candle[] = raw.map(r => ({
        time: Math.floor(r[0] / 1000), open: parseFloat(r[1]),
        high: parseFloat(r[2]),        low:  parseFloat(r[3]),
        close: parseFloat(r[4]),       volume: parseFloat(r[5]),
      }));
      const key = `${pair}_${tf}`;
      if (merge) {
        const existing = this.candleStore.get(key) ?? [];
        const times    = new Set(existing.map(c => c.time));
        for (const c of candles) if (!times.has(c.time)) existing.push(c);
        existing.sort((a, b) => a.time - b.time);
        this.candleStore.set(key, existing.slice(-MAX_CANDLES));
      } else {
        this.candleStore.set(key, candles);
      }
    } catch (e) {
      console.warn(`[Engine] fetch failed ${pair} ${tf}:`, e);
    }
  }

  // ── BTC trend ───────────────────────────────────────────────────────────────
  private async updateBtcTrend(): Promise<void> {
    const c4h = this.candleStore.get('BTCUSDT_4h') ?? [];
    const c1d = this.candleStore.get('BTCUSDT_6h') ?? [];   // use 6h as proxy for daily
    if (c4h.length < 60) return;

    const closes  = c4h.map(c => c.close);
    const highs   = c4h.map(c => c.high);
    const lows    = c4h.map(c => c.low);
    const i = c4h.length - 1;
    this.btcPrice = closes[i];

    const e20_4h = ema(closes, 20)[i];
    const e50_4h = ema(closes, 50)[i];
    const above4hEma20 = !isNaN(e20_4h) && closes[i] > e20_4h * 1.015;
    const above4hEma50 = !isNaN(e50_4h) && closes[i] > e50_4h;

    this.btcBullish = above4hEma20 && above4hEma50;
    this.marketPulse = classifyMarket(c4h, c1d, this.btcBullish);
    invalidateMarketCache();
    console.log(`[Engine] BTC $${this.btcPrice.toFixed(0)} | ${this.btcBullish ? '🟢 BULL' : '🔴 BEAR'}`);
  }

  // ── WebSocket ────────────────────────────────────────────────────────────────
  private connectWs(): void {
    if (!this.running) return;
    const streams: string[] = [];
    for (const pair of this.pairs)
      for (const tf of TIMEFRAMES)
        streams.push(`${pair.toLowerCase()}@kline_${tf}`);

    // Split into chunks
    const chunks: string[][] = [];
    for (let i = 0; i < streams.length; i += MAX_STREAMS)
      chunks.push(streams.slice(i, i + MAX_STREAMS));

    chunks.forEach((chunk, idx) => this.connectChunk(chunk, idx));
  }

  private connectChunk(streams: string[], idx: number): void {
    if (!this.running) return;
    const url = BINANCE_WS + streams.join('/');
    console.log(`[Engine] WS chunk-${idx} connecting: ${streams.length} streams`);
    try {
      const ws = new WebSocket(url);
      ws.onopen = () => {
        console.log(`[Engine] WS chunk-${idx} connected ✓`);
        this.failCount = 0;
        this.emitStatus();
        // Fetch missed candles on reconnect
        this.fetchMissedCandles(streams);
      };
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data as string);
          this.handleKline(msg.data);
        } catch {}
      };
      ws.onerror = () => {};
      ws.onclose = () => {
        const backoff = Math.min(RECONNECT_BASE * Math.pow(2, Math.min(this.failCount, 4)), 120_000);
        this.failCount++;
        console.log(`[Engine] WS chunk-${idx} closed — retry in ${backoff / 1000}s`);
        this.emitStatus();
        if (this.running) setTimeout(() => this.connectChunk(streams, idx), backoff);
      };
    } catch (e) {
      console.error(`[Engine] WS chunk-${idx} connect error:`, e);
      if (this.running) setTimeout(() => this.connectChunk(streams, idx), RECONNECT_BASE);
    }
  }

  private async fetchMissedCandles(streams: string[]): Promise<void> {
    const pairs = new Set<string>();
    for (const s of streams) {
      const [sym] = s.split('@');
      pairs.add(sym.toUpperCase());
    }
    for (const pair of pairs) {
      for (const tf of TIMEFRAMES) {
        await this.fetchCandles(pair, tf, 3, true);
      }
    }
  }

  private handleKline(k: any): void {
    if (!k) return;
    const pair = k.s as string;
    const tf   = k.i as Timeframe;
    if (!TIMEFRAMES.includes(tf)) return;
    const key = `${pair}_${tf}`;

    const candle: Candle = {
      time: Math.floor(k.t / 1000), open: parseFloat(k.o),
      high: parseFloat(k.h),        low:  parseFloat(k.l),
      close: parseFloat(k.c),       volume: parseFloat(k.v),
    };

    const store = this.candleStore.get(key);
    if (!store || !this.bootstrapped) return;

    if (store.length > 0 && store[store.length - 1].time === candle.time) {
      store[store.length - 1] = candle;
    } else {
      store.push(candle);
      if (store.length > MAX_CANDLES) store.shift();
    }

    if (!k.x) return;  // only on closed candles

    // Update BTC trend on BTC candle close
    if (pair === 'BTCUSDT') this.updateBtcTrend().catch(() => {});

    // Run ALL strategies on ALL timeframes
    try {
      const bullSigs = computeBullSignals(store, pair, tf, this.btcBullish);
      const bearSigs = computeBearSignals(store, pair, tf, !this.btcBullish);
      const rsiSigs  = computeRSISignals(store, pair, tf);

      // ── New strategies ──────────────────────────────────────────────────
      // MTF Short: fires on 1h, needs 4h candles too
      const mtfSigs: Signal[] = tf === '1h'
        ? computeMTFShortSignals(store, this.candleStore.get(`${pair}_4h`) ?? [], pair)
        : [];

      // Pump Exhaustion SHORT: fires on 4h only
      const pumpSigs: Signal[] = tf === '4h'
        ? computePumpExhaustionSignals(store, pair, tf)
        : [];

      // Volume Spike LONG: fires on 15m only, NO ML filter
      const spikeSigs: Signal[] = tf === '15m'
        ? computeVolumeSpikeSignals(store, pair, tf)
        : [];
      // Breakout LONG: 15m + 1h, NO ML filter
      // Backtest: 55.2% WR (15m) | 52.0% WR (1h) | positive EV on both
      const breakoutSigs: Signal[] = (tf === '15m' || tf === '1h')
        ? computeBreakoutLongSignals(store, pair, tf)
        : [];

      for (const sig of [...bullSigs, ...bearSigs, ...rsiSigs, ...mtfSigs, ...pumpSigs, ...spikeSigs, ...breakoutSigs]) {
        const dedupKey = `${sig.pair}_${sig.timeframe}_${sig.type}_${sig.candleTime}`;
        if (this.seenIds.has(dedupKey)) continue;
        this.seenIds.add(dedupKey);
        if (this.seenIds.size > 500) {
          const first = this.seenIds.values().next().value;
          if (first) this.seenIds.delete(first);
        }
        console.log(`[Engine] 🚨 ${sig.type} ${pair} ${tf} ${sig.tier} ${sig.confidence}%`);
        this.onSignal(sig);
      }
    } catch (e) {
      console.warn(`[Engine] Strategy error ${pair} ${tf}:`, e);
    }
  }

  private async persistCache(): Promise<void> {
    if (this.candleStore.size === 0) return;
    try {
      const saved = await saveCandleCache(this.candleStore);
      console.log(`[Engine] 💾 Saved ${saved} streams to cache`);
    } catch (e) {
      console.warn('[Engine] Cache save failed:', e);
    }
  }

  private emitStatus(): void { this.onStatus(this.getStatus()); }
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function sleep(ms: number): Promise<void> {
  return new Promise(r => setTimeout(r, ms));
}

async function fetchWithTimeout(url: string, timeout: number): Promise<Response> {
  const ctrl  = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    clearTimeout(timer);
    return r;
  } catch (e) {
    clearTimeout(timer);
    throw e;
  }
}
