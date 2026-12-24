// Histogram Still Climbing — Solana 1H paper bot (Dec 23 sprint).
// Rides MACD momentum: long while the 12/26 histogram is positive
// and still rising bar over bar, sized by histogram slope, with a
// trailing stop at 2.2x the 14-bar average true range from the best
// close since entry. Unlike a breakout bot it can enter mid-move,
// and unlike a regime bot it leaves the moment momentum rolls over.
// Deterministic: no clock, no randomness, no I/O of its own.
import { runBars, type OrderInput } from './vendor/makefun-bars.ts';

const SLIPPAGE_BPS = 700;

type Series = { closes: number[]; highs: number[]; lows: number[] };
const series = new Map<string, Series>();
let seen = 0;

function record(symbol: string, h: number, l: number, c: number): Series {
  let s = series.get(symbol);
  if (!s) { s = { closes: [], highs: [], lows: [] }; series.set(symbol, s); }
  s.closes.push(c); s.highs.push(h); s.lows.push(l);
  if (s.closes.length > 96) { s.closes.shift(); s.highs.shift(); s.lows.shift(); }
  return s;
}
function ema(values: number[], span: number): number {
  const k = 2 / (span + 1);
  let e = values[0];
  for (let i = 1; i < values.length; i++) e += (values[i] - e) * k;
  return e;
}
function rsi(closes: number[], period: number): number {
  if (closes.length <= period) return 50;
  let gain = 0, loss = 0;
  for (let i = closes.length - period; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    if (d > 0) gain += d; else loss -= d;
  }
  if (loss === 0) return 100;
  return 100 - 100 / (1 + gain / loss);
}

// Shared bookkeeping: exits first (caller decides which symbols are
// cut), then move each symbol toward its target weight with the cash
// actually on hand. Sells never fund same-bar buys, so buys are sized
// from current cash only.
function rebalance(state: any, targets: Map<string, number>, cut: Set<string>): OrderInput[] {
  const orders: OrderInput[] = [];
  const equity = Number(state.equity);
  const dust = equity * 0.012;
  let cash = Number(state.cash);
  for (const symbol of state.hello.symbols.map((e: any) => e.symbol)) {
    const position = state.positions.get(symbol);
    const held = position ? Number(state.value(symbol, position.qty)) : 0;
    if (cut.has(symbol)) {
      if (position && position.qty > 0n)
        orders.push({ side: 'sell', symbol, qty: position.qty, max_slippage_bps: SLIPPAGE_BPS });
      continue;
    }
    const delta = (targets.get(symbol) ?? 0) * equity - held;
    if (delta < -dust && position && position.qty > 0n) {
      const sellValue = Math.min(held, -delta);
      const qty = sellValue >= held * 0.97 ? position.qty
        : (position.qty * BigInt(Math.floor(sellValue))) / BigInt(Math.max(1, Math.floor(held)));
      if (qty > 0n) orders.push({ side: 'sell', symbol, qty, max_slippage_bps: SLIPPAGE_BPS });
    } else if (delta > dust && cash > dust) {
      const spend = Math.min(delta, cash * 0.97, Number(state.weightRoom(symbol)));
      if (spend > dust) {
        orders.push({ side: 'buy', symbol, notional_quote_units: BigInt(Math.floor(spend)), max_slippage_bps: SLIPPAGE_BPS });
        cash -= spend;
      }
    }
  }
  return orders.slice(0, state.hello.caps.max_orders_per_bar);
}

const peak = new Map<string, number>();
function histogram(closes: number[]): number {
  const macd = ema(closes, 12) - ema(closes, 26);
  const tail: number[] = [];
  for (let end = Math.max(27, closes.length - 8); end <= closes.length; end++)
    tail.push(ema(closes.slice(0, end), 12) - ema(closes.slice(0, end), 26));
  return macd - ema(tail, 9);
}
function atr(s: Series, period: number): number {
  let sum = 0, n = 0;
  for (let i = Math.max(1, s.closes.length - period); i < s.closes.length; i++) {
    sum += Math.max(s.highs[i] - s.lows[i],
      Math.abs(s.highs[i] - s.closes[i - 1]), Math.abs(s.lows[i] - s.closes[i - 1]));
    n += 1;
  }
  return n ? sum / n : 0;
}

await runBars({
  onBatch(state, batch) {
    for (const bar of batch.bars)
      record(bar.symbol, Number(bar.h), Number(bar.l), Number(bar.c));
    if (state.warmingUp) return [];
    seen += 1;
    const cut = new Set<string>();
    const scored: { symbol: string; score: number }[] = [];
    for (const { symbol } of state.hello.symbols) {
      const s = series.get(symbol);
      if (!s || s.closes.length < 40) continue;
      const last = s.closes[s.closes.length - 1];
      const hist = histogram(s.closes);
      const prevHist = histogram(s.closes.slice(0, -1));
      const position = state.positions.get(symbol);
      if (position && position.qty > 0n) {
        peak.set(symbol, Math.max(peak.get(symbol) ?? last, last));
        if (hist < 0 || last < (peak.get(symbol) ?? last) - 2.2 * atr(s, 14)) {
          cut.add(symbol); peak.delete(symbol); continue;
        }
      }
      if (hist > 0 && hist > prevHist && rsi(s.closes, 14) < 78)
        scored.push({ symbol, score: (hist - prevHist) / last });
      else if (position && position.qty > 0n)
        scored.push({ symbol, score: -0.001 });
    }
    if (seen % 6 !== 1 && cut.size === 0) return [];
    scored.sort((a, b) => b.score - a.score || (a.symbol < b.symbol ? -1 : 1));
    const targets = new Map<string, number>();
    [0.18, 0.1].forEach((w, i) => { if (scored[i]) targets.set(scored[i].symbol, w); });
    return rebalance(state, targets, cut);
  },
});
