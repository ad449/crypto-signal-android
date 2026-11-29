/**
 * demoTrader.ts — Paper Trading Account ($200, $10 margin x 5x leverage)
 * Same logic as Python demo_trader.py — auto-opens on signal, checks SL/TP every 10s
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Signal } from '../shared/types';

const STARTING_BALANCE  = 200.0;
const MARGIN_PER_TRADE  = 10.0;
const LEVERAGE          = 5;
const TAKER_FEE         = 0.0004;
const MAX_POSITIONS     = 5;
const CHECK_INTERVAL_MS = 10_000;
const STORAGE_KEY       = 'demo_account_v1';

export interface DemoPosition {
  id:          string;
  symbol:      string;
  side:        'LONG' | 'SHORT';
  qty:         number;
  entry:       number;
  mark:        number;
  sl:          number;
  tp:          number;
  trailAct:    number;
  trailDist:   number;
  trailActive: boolean;
  peak:        number;
  margin:      number;
  notional:    number;
  pnl:         number;
  fees:        number;
  confidence:  number;
  timeframe:   string;
  strategy:    string;
  openedAt:    number;
}

export interface DemoTrade {
  id:        string;
  symbol:    string;
  side:      'LONG' | 'SHORT';
  result:    'WIN' | 'LOSS';
  entry:     number;
  exit:      number;
  pnl:       number;
  pnlPct:    number;
  fees:      number;
  reason:    string;
  strategy:  string;
  timeframe: string;
  openedAt:  number;
  closedAt:  number;
}

export interface DemoSnapshot {
  balance:        number;
  equity:         number;
  unrealizedPnl:  number;
  closedPnl:      number;
  totalPnl:       number;
  returnPct:      number;
  lockedMargin:   number;
  totalFees:      number;
  openPositions:  DemoPosition[];
  tradeHistory:   DemoTrade[];
  stats: {
    total:    number;
    wins:     number;
    losses:   number;
    winRate:  number;
    avgWin:   number;
    avgLoss:  number;
    bestTrade: number;
    worstTrade: number;
  };
}

class DemoTraderClass {
  private balance        = STARTING_BALANCE;
  private openPositions: DemoPosition[] = [];
  private tradeHistory:  DemoTrade[]    = [];
  private totalFees      = 0;
  private checkTimer:    ReturnType<typeof setInterval> | null = null;
  private loaded         = false;

  // ── Load from storage ───────────────────────────────────────────────────
  async load(): Promise<void> {
    if (this.loaded) return;
    try {
      const saved = await AsyncStorage.getItem(STORAGE_KEY);
      if (saved) {
        const d = JSON.parse(saved);
        this.balance       = d.balance       ?? STARTING_BALANCE;
        this.openPositions = d.openPositions ?? [];
        this.tradeHistory  = d.tradeHistory  ?? [];
        this.totalFees     = d.totalFees     ?? 0;
      }
      this.loaded = true;
    } catch (e) { console.warn('[Demo] Load failed:', e); }
  }

  private async save(): Promise<void> {
    try {
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({
        balance:       this.balance,
        openPositions: this.openPositions,
        tradeHistory:  this.tradeHistory,
        totalFees:     this.totalFees,
      }));
    } catch (e) { console.warn('[Demo] Save failed:', e); }
  }

  // ── Open position ────────────────────────────────────────────────────────
  openPosition(sig: Signal): { success: boolean; error?: string } {
    if (this.balance < MARGIN_PER_TRADE)
      return { success: false, error: `Insufficient balance ($${this.balance.toFixed(2)})` };
    if (this.openPositions.length >= MAX_POSITIONS)
      return { success: false, error: `Max ${MAX_POSITIONS} positions` };
    if (this.openPositions.find(p => p.symbol === sig.pair && p.side === sig.type))
      return { success: false, error: `Already have ${sig.type} on ${sig.pair}` };

    const notional = MARGIN_PER_TRADE * LEVERAGE;
    const qty      = notional / sig.entry;
    const feeIn    = notional * TAKER_FEE;

    this.balance   -= MARGIN_PER_TRADE;
    this.totalFees += feeIn;

    const strategy = sig.indicators?.setupType ?? 'Unknown';

    this.openPositions.push({
      id:          Math.random().toString(36).slice(2, 10),
      symbol:      sig.pair,
      side:        sig.type,
      qty,
      entry:       sig.entry,
      mark:        sig.entry,
      sl:          sig.stopLoss,
      tp:          sig.takeProfit,
      trailAct:    sig.trailActivate || 0,
      trailDist:   sig.trailDistance || 0,
      trailActive: false,
      peak:        sig.entry,
      margin:      MARGIN_PER_TRADE,
      notional,
      pnl:         0,
      fees:        feeIn,
      confidence:  sig.confidence,
      timeframe:   sig.timeframe,
      strategy,
      openedAt:    Date.now(),
    });

    this.save();
    console.log(`[Demo] ✅ ${sig.type} ${sig.pair} ${sig.timeframe} @ $${sig.entry} | ${strategy} | conf=${sig.confidence}%`);
    return { success: true };
  }

  // ── Close position ───────────────────────────────────────────────────────
  closePositionById(id: string, closePrice: number, reason = 'manual'): boolean {
    const pos = this.openPositions.find(p => p.id === id);
    if (!pos) return false;
    this._close(pos, closePrice, reason);
    return true;
  }

  closePositionBySymbol(symbol: string, closePrice: number, reason = 'manual'): boolean {
    const pos = this.openPositions.find(p => p.symbol === symbol);
    if (!pos) return false;
    this._close(pos, closePrice, reason);
    return true;
  }

  private _close(pos: DemoPosition, closePrice: number, reason: string): void {
    const isLong   = pos.side === 'LONG';
    const gross    = isLong ? (closePrice - pos.entry) * pos.qty : (pos.entry - closePrice) * pos.qty;
    const feeOut   = pos.notional * TAKER_FEE;
    const netPnl   = gross - feeOut - pos.fees;
    const result: 'WIN'|'LOSS' = netPnl >= 0 ? 'WIN' : 'LOSS';

    this.balance   += pos.margin + netPnl;
    this.totalFees += feeOut;

    this.tradeHistory.unshift({
      id:        pos.id,
      symbol:    pos.symbol,
      side:      pos.side,
      result,
      entry:     pos.entry,
      exit:      closePrice,
      pnl:       Math.round(netPnl * 10000) / 10000,
      pnlPct:    Math.round(netPnl / pos.margin * 100 * 100) / 100,
      fees:      Math.round((feeOut + pos.fees) * 10000) / 10000,
      reason,
      strategy:  pos.strategy,
      timeframe: pos.timeframe,
      openedAt:  pos.openedAt,
      closedAt:  Date.now(),
    });
    this.tradeHistory   = this.tradeHistory.slice(0, 100);
    this.openPositions  = this.openPositions.filter(p => p.id !== pos.id);
    this.save();
    console.log(`[Demo] ${result} ${pos.side} ${pos.symbol} @ $${closePrice} | PnL=$${netPnl.toFixed(4)} (${reason})`);
  }

  // ── Background price + SL/TP checker ─────────────────────────────────────
  startChecker(): void {
    if (this.checkTimer) return;
    this.checkTimer = setInterval(() => this._checkAll(), CHECK_INTERVAL_MS);
    console.log('[Demo] Position checker started');
  }

  stopChecker(): void {
    if (this.checkTimer) { clearInterval(this.checkTimer); this.checkTimer = null; }
  }

  private async _checkAll(): Promise<void> {
    if (this.openPositions.length === 0) return;
    for (const pos of [...this.openPositions]) {
      try {
        const r = await fetch(
          `https://api.binance.com/api/v3/ticker/price?symbol=${pos.symbol}`,
          { signal: AbortSignal.timeout(5000) },
        );
        if (!r.ok) continue;
        const price = parseFloat((await r.json()).price);
        if (isNaN(price)) continue;

        pos.mark = price;
        const isLong = pos.side === 'LONG';

        // Update unrealized P&L
        const gross = isLong ? (price - pos.entry) * pos.qty : (pos.entry - price) * pos.qty;
        pos.pnl = gross - pos.fees;

        // Trailing stop activation
        if (!pos.trailActive && pos.trailAct > 0) {
          if (isLong  && price >= pos.trailAct) pos.trailActive = true;
          if (!isLong && price <= pos.trailAct) pos.trailActive = true;
        }

        // Trailing stop update
        if (pos.trailActive && pos.trailDist > 0) {
          if (isLong) {
            pos.peak = Math.max(pos.peak, price);
            const newSL = pos.peak - pos.trailDist;
            if (newSL > pos.sl) pos.sl = newSL;
          } else {
            pos.peak = Math.min(pos.peak, price);
            const newSL = pos.peak + pos.trailDist;
            if (newSL < pos.sl) pos.sl = newSL;
          }
        }

        // Check SL / TP
        if (isLong  ? price <= pos.sl : price >= pos.sl) this._close(pos, pos.sl, 'sl');
        else if (isLong ? price >= pos.tp : price <= pos.tp) this._close(pos, pos.tp, 'tp');

      } catch { /* network — keep checking */ }
    }
  }

  // ── Snapshot ─────────────────────────────────────────────────────────────
  getSnapshot(): DemoSnapshot {
    const unr      = this.openPositions.reduce((s, p) => s + p.pnl, 0);
    const closed   = this.tradeHistory;
    const wins     = closed.filter(t => t.result === 'WIN');
    const losses   = closed.filter(t => t.result === 'LOSS');
    const closedPnl= closed.reduce((s, t) => s + t.pnl, 0);

    return {
      balance:        Math.round(this.balance * 10000) / 10000,
      equity:         Math.round((this.balance + unr) * 10000) / 10000,
      unrealizedPnl:  Math.round(unr * 10000) / 10000,
      closedPnl:      Math.round(closedPnl * 10000) / 10000,
      totalPnl:       Math.round((closedPnl + unr) * 10000) / 10000,
      returnPct:      Math.round(((this.balance + unr - STARTING_BALANCE) / STARTING_BALANCE * 100) * 100) / 100,
      lockedMargin:   this.openPositions.reduce((s, p) => s + p.margin, 0),
      totalFees:      Math.round(this.totalFees * 10000) / 10000,
      openPositions:  this.openPositions,
      tradeHistory:   this.tradeHistory.slice(0, 20),
      stats: {
        total:      closed.length,
        wins:       wins.length,
        losses:     losses.length,
        winRate:    closed.length > 0 ? Math.round(wins.length / closed.length * 100 * 10) / 10 : 0,
        avgWin:     wins.length   > 0 ? Math.round(wins.reduce((s, t) => s + t.pnl, 0)   / wins.length   * 10000) / 10000 : 0,
        avgLoss:    losses.length > 0 ? Math.round(losses.reduce((s, t) => s + t.pnl, 0) / losses.length * 10000) / 10000 : 0,
        bestTrade:  wins.length   > 0 ? Math.max(...wins.map(t => t.pnl)) : 0,
        worstTrade: losses.length > 0 ? Math.min(...losses.map(t => t.pnl)) : 0,
      },
    };
  }

  reset(): void {
    this.balance       = STARTING_BALANCE;
    this.openPositions = [];
    this.tradeHistory  = [];
    this.totalFees     = 0;
    this.save();
    console.log('[Demo] Account reset to $200');
  }
}

export const DemoTrader = new DemoTraderClass();
