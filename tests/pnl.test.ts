/**
 * Signal Trade - P&L Calculation Tests
 *
 * Run with: bun test tests/pnl.test.ts
 */

import { describe, it, expect } from "bun:test";
import {
  computePnlPct,
  computeAuthorPnl,
  computePostedPnl,
  computeFullPnl,
  formatPnlPct,
  formatPrice,
  applyLeverage,
} from "../shared/pnl";

describe("computePnlPct", () => {
  describe("long positions", () => {
    it("calculates profit when price rises", () => {
      // Bought at $100, now $110 = +10%
      const pnl = computePnlPct(100, 110, "long", "hyperliquid");
      expect(pnl).toBe(10);
    });

    it("calculates loss when price falls", () => {
      // Bought at $100, now $90 = -10%
      const pnl = computePnlPct(100, 90, "long", "hyperliquid");
      expect(pnl).toBe(-10);
    });

    it("handles zero change", () => {
      const pnl = computePnlPct(100, 100, "long", "hyperliquid");
      expect(pnl).toBe(0);
    });
  });

  describe("short positions", () => {
    it("calculates profit when price falls", () => {
      // Shorted at $100, now $90 = +10% profit
      const pnl = computePnlPct(100, 90, "short", "hyperliquid");
      expect(pnl).toBe(10);
    });

    it("calculates loss when price rises", () => {
      // Shorted at $100, now $110 = -10% loss
      const pnl = computePnlPct(100, 110, "short", "hyperliquid");
      expect(pnl).toBe(-10);
    });
  });

  describe("polymarket trades", () => {
    it("YES position profit when price rises", () => {
      // Bought YES at $0.60, now $0.80 = +33.33%
      const pnl = computePnlPct(0.6, 0.8, "yes", "polymarket");
      expect(pnl).toBeCloseTo(33.33, 1);
    });

    it("YES position loss when price falls", () => {
      // Bought YES at $0.60, now $0.40 = -33.33%
      const pnl = computePnlPct(0.6, 0.4, "yes", "polymarket");
      expect(pnl).toBeCloseTo(-33.33, 1);
    });

    it("NO position follows same logic (not inverted)", () => {
      // Polymarket: NO tokens work the same - price change is profit/loss
      const pnl = computePnlPct(0.4, 0.6, "no", "polymarket");
      expect(pnl).toBeCloseTo(50, 1); // +50%
    });
  });

  describe("edge cases", () => {
    it("returns 0 for zero base price", () => {
      const pnl = computePnlPct(0, 100, "long", "hyperliquid");
      expect(pnl).toBe(0);
    });

    it("handles negative base price", () => {
      const pnl = computePnlPct(-100, 110, "long", "hyperliquid");
      expect(pnl).toBe(0);
    });
  });
});

describe("computeAuthorPnl", () => {
  it("returns P&L percentage", () => {
    const pnl = computeAuthorPnl(100, 120, "long", "hyperliquid");
    expect(pnl).toBe(20);
  });

  it("returns null for null author price", () => {
    const pnl = computeAuthorPnl(null, 120, "long", "hyperliquid");
    expect(pnl).toBeNull();
  });

  it("returns null for null current price", () => {
    const pnl = computeAuthorPnl(100, null, "long", "hyperliquid");
    expect(pnl).toBeNull();
  });
});

describe("computePostedPnl", () => {
  it("returns P&L percentage", () => {
    const pnl = computePostedPnl(100, 90, "short", "hyperliquid");
    expect(pnl).toBe(10);
  });

  it("returns null for null prices", () => {
    expect(computePostedPnl(null, 100, "long", "hyperliquid")).toBeNull();
    expect(computePostedPnl(100, null, "long", "hyperliquid")).toBeNull();
  });
});

describe("computeFullPnl", () => {
  it("returns full P&L result", () => {
    const result = computeFullPnl(100, 105, 120, "long", "hyperliquid");

    expect(result.author_pnl_pct).toBe(20); // 100 -> 120 = +20%
    expect(result.posted_pnl_pct).toBeCloseTo(14.29, 1); // 105 -> 120 = +14.29%
    expect(result.current_price).toBe(120);
    expect(result.movement_since_publish).toBe(20);
  });

  it("handles missing author price", () => {
    const result = computeFullPnl(null, 100, 110, "long", "hyperliquid");

    expect(result.author_pnl_pct).toBeNull();
    expect(result.posted_pnl_pct).toBe(10);
  });

  it("handles short positions correctly", () => {
    const result = computeFullPnl(100, 100, 80, "short", "hyperliquid");

    expect(result.author_pnl_pct).toBe(20); // Price fell 20%, short profits
    expect(result.posted_pnl_pct).toBe(20);
  });
});

describe("formatPnlPct", () => {
  it("formats positive P&L", () => {
    expect(formatPnlPct(10)).toBe("+10.00%");
    expect(formatPnlPct(5.5)).toBe("+5.50%");
  });

  it("formats negative P&L", () => {
    expect(formatPnlPct(-10)).toBe("-10.00%");
    expect(formatPnlPct(-5.5)).toBe("-5.50%");
  });

  it("formats zero", () => {
    expect(formatPnlPct(0)).toBe("+0.00%");
  });

  it("handles null", () => {
    expect(formatPnlPct(null)).toBe("--");
  });

  it("formats extreme values with K suffix", () => {
    expect(formatPnlPct(15000)).toBe("15.0K%");
    expect(formatPnlPct(-12000)).toBe("-12.0K%");
  });
});

describe("formatPrice", () => {
  it("formats with default decimals", () => {
    expect(formatPrice(100.5)).toBe("100.50");
    expect(formatPrice(2143.456)).toBe("2143.46");
  });

  it("formats with custom decimals", () => {
    expect(formatPrice(100.5678, 4)).toBe("100.5678");
    expect(formatPrice(100.5, 0)).toBe("101");
  });

  it("handles null", () => {
    expect(formatPrice(null)).toBe("--");
  });
});

describe("applyLeverage", () => {
  it("multiplies P&L by leverage", () => {
    expect(applyLeverage(10, 5)).toBe(50);
    expect(applyLeverage(-10, 3)).toBe(-30);
  });

  it("handles null P&L", () => {
    expect(applyLeverage(null, 5)).toBeNull();
  });

  it("handles zero/negative leverage", () => {
    expect(applyLeverage(10, 0)).toBe(10);
    expect(applyLeverage(10, -1)).toBe(10);
  });
});

describe("real-world scenarios", () => {
  it("ETH long trade example", () => {
    // Author published at $2100, we posted at $2150, now $2200
    const result = computeFullPnl(2100, 2150, 2200, "long", "hyperliquid");

    expect(result.author_pnl_pct).toBeCloseTo(4.76, 1); // +4.76%
    expect(result.posted_pnl_pct).toBeCloseTo(2.33, 1); // +2.33%
  });

  it("BTC short trade example", () => {
    // Shorted at $70000, now $68000
    const result = computeFullPnl(70000, 70000, 68000, "short", "hyperliquid");

    expect(result.author_pnl_pct).toBeCloseTo(2.86, 1); // Price fell ~2.86%, short profits
    expect(result.posted_pnl_pct).toBeCloseTo(2.86, 1);
  });

  it("Polymarket YES trade example", () => {
    // Bought YES at $0.65, now $0.85
    const result = computeFullPnl(0.65, 0.65, 0.85, "yes", "polymarket");

    expect(result.posted_pnl_pct).toBeCloseTo(30.77, 1); // +30.77%
  });
});
