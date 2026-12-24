// Histogram Still Climbing — Solana 1H paper-trading bot.
//
// This one rides momentum rather than breakouts: it goes long
// while the 12/26 MACD histogram is positive and still rising bar
// over bar, so it can join a move already under way instead of
// waiting for a new high. Candidates are ranked by histogram
// slope relative to price, the best two are held at 18% and 10%
// of equity, and RSI(14) under 78 keeps it out of blow-off tops.
//
// Exits are momentum-based too: a position is cut when the
// histogram turns negative, or when price falls 2.2x the 14-bar
// average true range below the best close since entry, whichever
// happens first — the histogram for slow rollovers, the trailing
// stop for sharp ones. Decisions happen every sixth bar unless
// something must be cut. The bot is deterministic: no clock, no
// randomness, no own I/O.
import { runBars, type OrderInput } from './vendor/makefun-bars.ts';

const MAX_SLIPPAGE_BPS = 700;
const HISTORY = 96;

type Bars = { closes: number[]; highs: number[]; lows: number[] };
const history = new Map<string, Bars>();
const bestClose = new Map<string, number>(); // trailing-stop anchor
let barsSeen = 0;

function remember(symbol: string, high: number, low: number, close: number): Bars {
  let bars = history.get(symbol);
  if (!bars) {
    bars = { closes: [], highs: [], lows: [] };
    history.set(symbol, bars);
  }
  bars.closes.push(close);
  bars.highs.push(high);
  bars.lows.push(low);
  if (bars.closes.length > HISTORY) {
    bars.closes.shift();
    bars.highs.shift();
    bars.lows.shift();
  }
  return bars;
}

function ema(values: number[], span: number): number {
  const weight = 2 / (span + 1);
  let average = values[0];
  for (let i = 1; i < values.length; i++) {
    average += (values[i] - average) * weight;
  }
  return average;
}

function rsi(closes: number[], period: number): number {
  if (closes.length <= period) return 50;
  let gains = 0;
  let losses = 0;
  for (let i = closes.length - period; i < closes.length; i++) {
    const change = closes[i] - closes[i - 1];
    if (change > 0) gains += change;
    else losses -= change;
  }
  if (losses === 0) return 100;
  return 100 - 100 / (1 + gains / losses);
}

// MACD histogram: the 12/26 EMA spread minus its own 9-bar EMA.
// The signal line is rebuilt from the last few spreads each call,
// which keeps the bot stateless apart from the bar history.
function histogram(closes: number[]): number {
  const spread = (end: number) =>
    ema(closes.slice(0, end), 12) - ema(closes.slice(0, end), 26);
  const recentSpreads: number[] = [];
  for (let end = Math.max(27, closes.length - 8); end <= closes.length; end++) {
    recentSpreads.push(spread(end));
  }
  return spread(closes.length) - ema(recentSpreads, 9);
}

function averageTrueRange(bars: Bars, period: number): number {
  let sum = 0;
  let count = 0;
  for (let i = Math.max(1, bars.closes.length - period); i < bars.closes.length; i++) {
    sum += Math.max(
      bars.highs[i] - bars.lows[i],
      Math.abs(bars.highs[i] - bars.closes[i - 1]),
      Math.abs(bars.lows[i] - bars.closes[i - 1]),
    );
    count += 1;
  }
  return count ? sum / count : 0;
}

// Turn target weights into orders. Cut symbols are sold in full;
// the rest are trimmed or topped up toward their target. Buys are
// sized from cash on hand only, and moves under 1.2% of equity
// are treated as dust and skipped.
function ordersToward(
  state: any,
  targets: Map<string, number>,
  cut: Set<string>,
): OrderInput[] {
  const orders: OrderInput[] = [];
  const equity = Number(state.equity);
  const dust = equity * 0.012;
  let cash = Number(state.cash);
  for (const symbol of state.hello.symbols.map((e: any) => e.symbol)) {
    const position = state.positions.get(symbol);
    const held = position ? Number(state.value(symbol, position.qty)) : 0;
    if (cut.has(symbol)) {
      if (position && position.qty > 0n) {
        orders.push({
          side: 'sell', symbol, qty: position.qty,
          max_slippage_bps: MAX_SLIPPAGE_BPS,
        });
      }
      continue;
    }
    const delta = (targets.get(symbol) ?? 0) * equity - held;
    if (delta < -dust && position && position.qty > 0n) {
      const sellValue = Math.min(held, -delta);
      const qty = sellValue >= held * 0.97
        ? position.qty
        : (position.qty * BigInt(Math.floor(sellValue))) /
          BigInt(Math.max(1, Math.floor(held)));
      if (qty > 0n) {
        orders.push({
          side: 'sell', symbol, qty, max_slippage_bps: MAX_SLIPPAGE_BPS,
        });
      }
    } else if (delta > dust && cash > dust) {
      const spend = Math.min(delta, cash * 0.97, Number(state.weightRoom(symbol)));
      if (spend > dust) {
        orders.push({
          side: 'buy', symbol,
          notional_quote_units: BigInt(Math.floor(spend)),
          max_slippage_bps: MAX_SLIPPAGE_BPS,
        });
        cash -= spend;
      }
    }
  }
  return orders.slice(0, state.hello.caps.max_orders_per_bar);
}

await runBars({
  onBatch(state, batch) {
    for (const bar of batch.bars) {
      remember(bar.symbol, Number(bar.h), Number(bar.l), Number(bar.c));
    }
    if (state.warmingUp) return [];
    barsSeen += 1;

    const cut = new Set<string>();
    const candidates: { symbol: string; score: number }[] = [];
    for (const { symbol } of state.hello.symbols) {
      const bars = history.get(symbol);
      if (!bars || bars.closes.length < 40) continue;
      const last = bars.closes[bars.closes.length - 1];
      const histNow = histogram(bars.closes);
      const histBefore = histogram(bars.closes.slice(0, -1));
      const position = state.positions.get(symbol);

      if (position && position.qty > 0n) {
        const anchor = Math.max(bestClose.get(symbol) ?? last, last);
        bestClose.set(symbol, anchor);
        const trailedOut = last < anchor - 2.2 * averageTrueRange(bars, 14);
        if (histNow < 0 || trailedOut) {
          cut.add(symbol);
          bestClose.delete(symbol);
          continue;
        }
      }

      if (histNow > 0 && histNow > histBefore && rsi(bars.closes, 14) < 78) {
        candidates.push({ symbol, score: (histNow - histBefore) / last });
      } else if (position && position.qty > 0n) {
        // Momentum no longer rising, but not broken either: hold
        // with a score below any fresh candidate.
        candidates.push({ symbol, score: -0.001 });
      }
    }

    if (barsSeen % 6 !== 1 && cut.size === 0) return [];
    candidates.sort(
      (a, b) => b.score - a.score || (a.symbol < b.symbol ? -1 : 1),
    );
    const targets = new Map<string, number>();
    [0.18, 0.1].forEach((weight, i) => {
      if (candidates[i]) targets.set(candidates[i].symbol, weight);
    });
    return ordersToward(state, targets, cut);
  },
});
