/**
 * Signal Trade - Thesis Extraction Tests
 *
 * Run with: bun test tests/thesis.test.ts
 */

import { describe, it, expect } from "bun:test";
import { extractThesesFromText } from "../shared/thesis";

describe("extractThesesFromText", () => {
  describe("bullish detection", () => {
    it("detects bullish sentiment for ETH", () => {
      const theses = extractThesesFromText("Super bullish on ETH, accumulating here");
      expect(theses.length).toBe(1);
      expect(theses[0].direction).toBe("bullish");
      expect(theses[0].keywords).toContain("ETH");
    });

    it("detects bullish sentiment with price target", () => {
      const theses = extractThesesFromText("BTC to 100k, loading up here. This is the opportunity of a lifetime.");
      expect(theses.length).toBe(1);
      expect(theses[0].direction).toBe("bullish");
      expect(theses[0].keywords).toContain("BTC");
    });

    it("detects bullish patterns like moon, pump, calls", () => {
      const theses = extractThesesFromText("SOL is going to moon. Buying calls here.");
      expect(theses.length).toBe(1);
      expect(theses[0].direction).toBe("bullish");
    });
  });

  describe("bearish detection", () => {
    it("detects bearish sentiment", () => {
      const theses = extractThesesFromText("Very bearish on ETH, shorting here");
      expect(theses.length).toBe(1);
      expect(theses[0].direction).toBe("bearish");
    });

    it("detects bearish patterns like crash, dump, sell", () => {
      const theses = extractThesesFromText("BTC is going to crash. Selling everything. This is a bubble.");
      expect(theses.length).toBe(1);
      expect(theses[0].direction).toBe("bearish");
    });

    it("detects warning/risk signals as bearish", () => {
      const theses = extractThesesFromText("Red flag on DOGE - looks like a scam. Avoid this.");
      expect(theses.length).toBe(1);
      expect(theses[0].direction).toBe("bearish");
      expect(theses[0].keywords).toContain("DOGE");
    });
  });

  describe("asset detection", () => {
    it("detects multiple assets", () => {
      const theses = extractThesesFromText("Bullish on both ETH and SOL. Loading up on both.");
      expect(theses.length).toBe(2);
      const tickers = theses.map(t => t.keywords[0]);
      expect(tickers).toContain("ETH");
      expect(tickers).toContain("SOL");
    });

    it("detects assets by full name", () => {
      const theses = extractThesesFromText("Very bullish on Bitcoin. Ethereum is going to moon too.");
      expect(theses.length).toBe(2);
      const tickers = theses.map(t => t.keywords[0]);
      expect(tickers).toContain("BTC");
      expect(tickers).toContain("ETH");
    });

    it("detects assets with $ prefix", () => {
      const theses = extractThesesFromText("$SOL is the best trade right now. Very bullish.");
      expect(theses.length).toBe(1);
      expect(theses[0].keywords).toContain("SOL");
    });

    it("limits to max 3 theses per source", () => {
      const theses = extractThesesFromText(
        "Bullish on BTC, ETH, SOL, ARB, OP. All going up."
      );
      expect(theses.length).toBeLessThanOrEqual(3);
    });
  });

  describe("neutral/no signal", () => {
    it("returns empty for neutral text", () => {
      const theses = extractThesesFromText("The market is moving sideways. Hard to say what happens next.");
      expect(theses.length).toBe(0);
    });

    it("returns empty for very short text", () => {
      const theses = extractThesesFromText("Hi");
      expect(theses.length).toBe(0);
    });

    it("returns empty for no crypto mentions with no direction", () => {
      const theses = extractThesesFromText("The weather is nice today. I went for a walk.");
      expect(theses.length).toBe(0);
    });
  });

  describe("confidence calculation", () => {
    it("higher confidence for stronger signals", () => {
      const weak = extractThesesFromText("Maybe bullish on ETH");
      const strong = extractThesesFromText(
        "Super bullish on ETH! Moon incoming! Buy buy buy! Going to pump! Accumulating aggressively!"
      );

      expect(strong[0].confidence).toBeGreaterThan(weak[0].confidence);
    });

    it("confidence is between 0.3 and 0.95", () => {
      const theses = extractThesesFromText("Bullish on BTC, going to moon, buy the dip!");
      expect(theses[0].confidence).toBeGreaterThanOrEqual(0.3);
      expect(theses[0].confidence).toBeLessThanOrEqual(0.95);
    });
  });

  describe("time horizon detection", () => {
    it("detects intraday horizon", () => {
      const theses = extractThesesFromText("Bullish on ETH today, looking for a quick scalp");
      expect(theses[0].time_horizon).toBe("intraday");
    });

    it("detects long-term horizon", () => {
      const theses = extractThesesFromText("Bullish on BTC for the long term. HODL for years.");
      expect(theses[0].time_horizon).toBe("long");
    });
  });

  describe("thesis structure", () => {
    it("has required fields", () => {
      const theses = extractThesesFromText("Bullish on ETH");
      const thesis = theses[0];

      expect(thesis.id).toBeDefined();
      expect(thesis.id).toMatch(/^thesis_\d+_ETH$/);
      expect(thesis.thesis_text).toBe("Bullish on ETH");
      expect(thesis.direction).toBe("bullish");
      expect(thesis.status).toBe("saved");
      expect(thesis.created_at).toBeDefined();
      expect(thesis.keywords).toBeInstanceOf(Array);
    });
  });
});
