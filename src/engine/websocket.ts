/**
 * websocket.ts — Binance WebSocket manager
 *
 * Connects to Binance combined stream (same as Python engine).
 * Maintains a rolling candle store per pair+TF.
 * Runs the strategy on every closed candle.
 * Emits signals via callback.
 *
 * Architecture:
 *   - Bootstrap: fetch historical candles via REST for each pair×TF
 *   - Live:      subscribe to Binance combined kline stream
 *   - On closed candle: run computeSignals → emit if new signal found
 */

import type { Candle, Signal, Timeframe } from '../shared/types';
import { computeSignals } from './strategy';

// ─── Constants ────────────────────────────────────────────────────────────────
const BINANCE_WS_BASE  = 'wss://stream.binance.com:9443/stream?streams=';
const BINANCE_REST     = 'https://api.binance.com/api/v3/klines';
const MAX_CANDLES      = 900;   // per stream
const RECONNECT_DELAY  = 3000;  // ms
const BOOTSTRAP_BATCH  = 20;    // pairs per REST batch
const BOOTSTRAP_DELAY  = 300;   // ms between batches

const TF_LIMITS: Record<Timeframe, number> = {
  '15m': 900, '30m': 560, '4h': 262, '6h': 248,
};

// ─── Types ────────────────────────────────────────────────────────────────────
export type SignalCallback   = (signal: Signal) => void;
export type StatusCallback   = (status: EngineStatus) => void;

export interface EngineStatus {
  connected:    boolean;
  bootstrapped: boolean;
  pairs:        number;
  streams:      number;
  lastUpdate:   number;
}

interface KlineMsg {
  e: string;       // 'kline'
  s: string;       // symbol
  k: {
    t: number;     // open time ms
    o: string; h: string; l: string; c: string; v: string;
    x: boolean;    // is candle closed?
    i: string;     // interval
  };
}

// ─── Engine class ─────────────────────────────────────────────────────────────
export class BinanceEngine {
  private pairs:       string[]    = [];
  private timeframes:  Timeframe[] = ['15m', '30m', '4h', '6h'];
  private candleStore: Map<string, Candle[]> = new Map();
  private seenIds:     Set<string> = new Set();

  private ws:          WebSocket | null = null;
  private reconnTimer: ReturnType<typeof setTimeout> | null = null;
  private running      = false;
  private bootstrapped = false;

  private onSignal:   SignalCallback;
  private onStatus:   StatusCallback;

  constructor(onSignal: SignalCallback, onStatus: StatusCallback) {
    this.onSignal = onSignal;
    this.onStatus = onStatus;
  }

  // ─── Public API ─────────────────────────────────────────────────────────────
  async start(pairs: string[]): Promise<void> {
    this.pairs   = pairs;
    this.running = true;
    this.emitStatus();

    await this.bootstrap();
    this.connectWs();
  }

  stop(): void {
    this.running = false;
    if (this.reconnTimer) clearTimeout(this.reconnTimer);
    if (this.ws) { this.ws.close(); this.ws = null; }
  }

  getCandles(pair: string, tf: Timeframe): Candle[] {
    return this.candleStore.get(`${pair}_${tf}`) ?? [];
  }

  getStatus(): EngineStatus {
    return {
      connected:    this.ws?.readyState === WebSocket.OPEN,
      bootstrapped: this.bootstrapped,
      pairs:        this.pairs.length,
      streams:      this.candleStore.size,
      lastUpdate:   Date.now(),
    };
  }

  // ─── Bootstrap (REST) ────────────────────────────────────────────────────────
  private async bootstrap(): Promise<void> {
    console.log(`[Engine] Bootstrapping ${this.pairs.length} pairs × ${this.timeframes.length} TFs…`);
    const tasks: Array<[string, Timeframe]> = [];
    for (const pair of this.pairs)
      for (const tf of this.timeframes)
        tasks.push([pair, tf]);

    for (let i = 0; i < tasks.length; i += BOOTSTRAP_BATCH) {
      const batch = tasks.slice(i, i + BOOTSTRAP_BATCH);
      await Promise.all(batch.map(([pair, tf]) => this.fetchCandles(pair, tf)));
      if (i + BOOTSTRAP_BATCH < tasks.length) {
        await sleep(BOOTSTRAP_DELAY);
      }
    }

    this.bootstrapped = true;
    console.log(`[Engine] Bootstrap complete — ${this.candleStore.size} streams`);
    this.emitStatus();
  }

  private async fetchCandles(pair: string, tf: Timeframe): Promise<void> {
    const limit = TF_LIMITS[tf];
    const url   = `${BINANCE_REST}?symbol=${pair}&interval=${tf}&limit=${limit}`;
    try {
      const resp = await fetchWithTimeout(url, 10000);
      const raw: any[][] = await resp.json();
      const candles: Candle[] = raw.map(r => ({
        time:   Math.floor(r[0] / 1000),
        open:   parseFloat(r[1]),
        high:   parseFloat(r[2]),
        low:    parseFloat(r[3]),
        close:  parseFloat(r[4]),
        volume: parseFloat(r[5]),
      }));
      this.candleStore.set(`${pair}_${tf}`, candles);
    } catch (e) {
      console.warn(`[Engine] Failed to fetch ${pair} ${tf}:`, e);
    }
  }

  // ─── WebSocket ───────────────────────────────────────────────────────────────
  private connectWs(): void {
    if (!this.running) return;

    // Binance combined stream: up to 1024 streams per connection
    // Split into chunks of 200 streams
    const streams: string[] = [];
    for (const pair of this.pairs)
      for (const tf of this.timeframes)
        streams.push(`${pair.toLowerCase()}@kline_${tf}`);

    // Connect first chunk (Android handles max ~400 streams fine)
    const chunk   = streams.slice(0, 400);
    const url     = BINANCE_WS_BASE + chunk.join('/');

    console.log(`[Engine] Connecting WS — ${chunk.length} streams`);

    try {
      this.ws = new WebSocket(url);

      this.ws.onopen = () => {
        console.log('[Engine] WebSocket connected ✓');
        this.emitStatus();
      };

      this.ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data as string);
          this.handleKline(msg.data as KlineMsg);
        } catch { /* ignore malformed */ }
      };

      this.ws.onerror = (e) => {
        console.warn('[Engine] WebSocket error:', e);
      };

      this.ws.onclose = () => {
        console.log('[Engine] WebSocket closed — reconnecting…');
        this.emitStatus();
        if (this.running) {
          this.reconnTimer = setTimeout(() => this.connectWs(), RECONNECT_DELAY);
        }
      };
    } catch (e) {
      console.error('[Engine] Failed to create WebSocket:', e);
      if (this.running) {
        this.reconnTimer = setTimeout(() => this.connectWs(), RECONNECT_DELAY);
      }
    }
  }

  // ─── Handle incoming kline message ──────────────────────────────────────────
  private handleKline(msg: KlineMsg): void {
    if (!msg || msg.e !== 'kline') return;
    const k      = msg.k;
    const pair   = msg.s;
    const tf     = k.i as Timeframe;
    const key    = `${pair}_${tf}`;
    const candle: Candle = {
      time:   Math.floor(k.t / 1000),
      open:   parseFloat(k.o),
      high:   parseFloat(k.h),
      low:    parseFloat(k.l),
      close:  parseFloat(k.c),
      volume: parseFloat(k.v),
    };

    const store = this.candleStore.get(key);
    if (!store) return;   // not bootstrapped yet

    // Update last candle or append
    if (store.length > 0 && store[store.length - 1].time === candle.time) {
      store[store.length - 1] = candle;
    } else {
      store.push(candle);
      if (store.length > MAX_CANDLES) store.shift();
    }

    // Only run strategy on CLOSED candles
    if (!k.x) return;

    // Run strategy
    try {
      const signals = computeSignals(store, pair, tf);
      for (const sig of signals) {
        // Dedup by pair+tf+candleTime
        const dedupKey = `${sig.pair}_${sig.timeframe}_${sig.candleTime}`;
        if (this.seenIds.has(dedupKey)) continue;
        this.seenIds.add(dedupKey);
        // Keep seenIds bounded
        if (this.seenIds.size > 500) {
          const first = this.seenIds.values().next().value;
          if (first) this.seenIds.delete(first);
        }
        console.log(`[Engine] 🚨 Signal: ${sig.type} ${sig.pair} ${sig.timeframe} | ${sig.tier} | ${sig.confidence}%`);
        this.onSignal(sig);
      }
    } catch (e) {
      console.warn(`[Engine] Strategy error on ${pair} ${tf}:`, e);
    }
  }

  private emitStatus(): void {
    this.onStatus(this.getStatus());
  }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────
function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function fetchWithTimeout(url: string, timeout: number): Promise<Response> {
  const controller = new AbortController();
  const timer      = setTimeout(() => controller.abort(), timeout);
  try {
    const resp = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    return resp;
  } catch (e) {
    clearTimeout(timer);
    throw e;
  }
}
